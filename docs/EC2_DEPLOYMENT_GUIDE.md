# Deploying Nimbus CI on EC2

Nimbus serves the Next.js frontend from Vercel and runs the backend on a single Ubuntu EC2 instance with k3s. This guide records the deployed topology and the steps used to move the backend to `nimbus-ci-backend-aws.duckdns.org`.

## Architecture and TLS termination

```mermaid
flowchart LR
    User["Browser"] -->|"Load frontend"| Vercel["Vercel · Next.js"]
    User -.->|"Resolve backend hostname"| DNS["DuckDNS A record"]
    DNS -.->|"Returns EC2 public IPv4"| User
    User -->|"HTTPS /api and WSS /ws"| Edge
    GitHub["GitHub push webhook"] -->|"HTTPS /api/webhooks/github"| Edge
    subgraph EC2["Ubuntu EC2 · k3s"]
      Edge["ingress-nginx · TLS termination"]
      TLS["nimbus-tls-new"] -.->|"Certificate and private key"| Edge
      Edge -->|"HTTP :8000 /api and /health"| API["Nimbus API"]
      Edge -->|"WebSocket :8001 /ws"| Stream["Nimbus streamer"]
      API -->|"Enqueue jobs"| Redis["Redis / BullMQ"]
      Redis --> Worker["Nimbus worker · Docker-in-Docker"]
      Redis --> Metrics["Nimbus metrics"]
      Prom["Prometheus"] -->|"Scrape /metrics"| Metrics
      KEDA["KEDA · optional"] -->|"Query queue depth"| Prom
      KEDA -.->|"Adjust replicas"| Worker
    end
    API --> DB["Supabase PostgreSQL"]
    Worker --> Kafka["Aiven Kafka"]
    Kafka --> Stream
    Stream -->|"Persist logs"| DB
    Actions["GitHub Actions"] -->|"Publish images"| GHCR["GHCR"]
    Actions -->|"SSH deploy"| EC2
    GHCR -->|"Pull images"| EC2
```

DuckDNS answers the DNS query with the instance's public IP. The client then opens its own connection to EC2 on port 443 and sends the hostname during the TLS handshake. ingress-nginx presents the certificate from the Kubernetes TLS secret, decrypts the request, and forwards it according to the hostname and path. The browser's WebSocket connection uses the same TLS entry point, and nginx forwards the upgrade to the streamer. Traffic from ingress to the internal Nimbus Services uses HTTP. [Kubernetes Ingress TLS](https://kubernetes.io/docs/concepts/services-networking/ingress/#tls)

## 1. Connect to the Ubuntu host

Allow SSH from your administrative source and expose TCP 443 for browser and webhook traffic. If your ingress uses HTTP redirects or HTTP-01 validation, expose TCP 80 as well. Confirm that the public IPv4 in the EC2 console matches the IP you use for SSH.

From PowerShell, substitute your local key path and instance IP.

```powershell
ssh -i '<path-to-key.pem>' ubuntu@<ec2-public-ip>
```

If the host is new to your SSH client, compare its displayed fingerprint with the output of this command in a trusted session on the instance, such as the EC2 browser terminal.

```bash
sudo ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

The server fingerprint identifies the host. The local `.pem` authenticates your login. If Windows OpenSSH reports **Unprotected private key file**, restrict the key's Windows file permissions to your account before retrying. Keep the private key outside the repository.

From that SSH session, use Kubernetes to inspect pods or open a shell in a container.

```bash
sudo k3s kubectl get nodes -o wide
sudo k3s kubectl -n default get pods,svc,ingress
sudo k3s kubectl -n default logs deployment/nimbus-api --tail=100
sudo k3s kubectl -n default exec -it deployment/nimbus-api -- sh
```

SSH connects to the EC2 host. `kubectl exec` runs the shell inside the selected pod. For a multi-container pod, specify the container with `-c`.

## 2. Run k3s with the nginx ingress class

The recorded deployment uses the community ingress-nginx controller and disables the Traefik controller bundled with k3s. For an existing cluster, merge this into `/etc/rancher/k3s/config.yaml`, preserving other settings, then restart k3s during a maintenance window. For a fresh k3s install the equivalent server flag is `--disable=traefik`. [K3s packaged components](https://docs.k3s.io/installation/packaged-components)

```yaml
disable:
  - traefik
```

```bash
sudo systemctl restart k3s
sudo k3s kubectl get ingressclass
sudo k3s kubectl -n ingress-nginx get pods,svc -o wide
sudo k3s kubectl -n default describe ingress nimbus-ingress
```

[Ingress setup notes](INGRESS_SETUP.md) record the original controller manifest. Use them to understand the existing installation. The controller needs a working path from EC2 ports 80 and 443 to its listeners. A bare-metal NodePort Service by itself exposes the assigned NodePorts, so check how 80 and 443 reach the controller on your host. The Nimbus manifest selects it with `ingressClassName: nginx`.

Community ingress-nginx was retired in March 2026. Fresh internet-facing deployments should use a maintained controller and adapt the Ingress class and controller-specific annotations. [Ingress NGINX retirement](https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/)

## 3. Configure backend dependencies and deploy

- Start the existing Supabase PostgreSQL project and Aiven Kafka service. Keep their connection values in server-side configuration. The API and streamer read `DATABASE_URL` from `nimbus-secrets`. The worker publishes job logs to Kafka, and the streamer consumes and saves them.
- Prepare the Redis endpoint expected by the manifests. In this setup the API, worker, and metrics exporter connect through the node IP on port 6379. Keep Redis reachable by those pods and private to the deployment.
- Follow the [deployment notes](DEPLOYMENT_GUIDE.md) for the service prerequisites and database schema. Inspect the secret references in [the Kubernetes manifests](../infra/k8s/) when provisioning `nimbus-secrets` and Kafka configuration. The server's `.env` and the Kubernetes Secret serve different consumers, so synchronize shared settings when you change them.
- Set the Nimbus GitHub Actions secrets `EC2_HOST`, `EC2_USER`, and `EC2_SSH_KEY`. The [deploy workflow](../.github/workflows/deploy-backend.yml) builds API, worker, streamer, and metrics images and pushes them to GHCR. The SSH job fetches the triggering commit into a temporary checkout, renders the k3s manifests with those exact image tags, and waits for all four rollouts.
- Apply required database schema changes as a separate, reviewed operation. The EC2 deployment workflow does not run `prisma db push`. An earlier deploy stopped there because the Supabase pooler could not locate the paused project's tenant. Start Supabase before testing features that use the database.
- Install KEDA before applying [the worker ScaledObject](../infra/k8s/keda/nimbus-worker-scaledobject.yaml). The workflow's top-level manifest apply does not include this nested file. Confirm Prometheus is scraping the exporter and the scaler can query the queue gauge before testing autoscaling.

## 4. Point DuckDNS at EC2

Enter the current EC2 public IPv4 in the DuckDNS dashboard and select **Update IP**. Query public DNS before moving on.

```bash
domain=nimbus-ci-backend-aws.duckdns.org
dig +short A "$domain" @1.1.1.1
```

The A record should match the EC2 console. A manual IP update in the DuckDNS dashboard requires no token. The TXT challenge update in the next section uses the DuckDNS account token.

## 5. Issue the Let's Encrypt certificate with Certbot

On EC2, install Certbot and `dig` if needed, then start a manual DNS challenge. Leave that terminal waiting at the prompt.

```bash
sudo apt-get install certbot dnsutils
domain=nimbus-ci-backend-aws.duckdns.org
sudo certbot certonly --manual --preferred-challenges dns \
  --cert-name "$domain" -d "$domain"
```

In another Ubuntu terminal, publish the current challenge value. Enter the account token at the hidden prompt. DuckDNS serves the subdomain's TXT value at its child names, including the `_acme-challenge` name. [DuckDNS TXT API](https://www.duckdns.org/spec.jsp) · [Certbot manual mode](https://eff-certbot.readthedocs.io/en/stable/using.html#manual)

```bash
read -rsp 'DuckDNS token: ' token; echo
read -rp 'Certbot TXT value: ' challenge
printf '%s' "$token" | curl -fsS -G https://www.duckdns.org/update \
  --data-urlencode 'domains=nimbus-ci-backend-aws' \
  --data-urlencode 'token@-' \
  --data-urlencode "txt=$challenge"
unset token challenge
dig +short TXT _acme-challenge.nimbus-ci-backend-aws.duckdns.org @1.1.1.1
```

Wait for DuckDNS to return `OK` and for the lookup to show the exact challenge value. Then press Enter in Certbot. If validation fails and you restart Certbot, publish the newly issued challenge before continuing.

## 6. Attach the certificate and verify HTTPS

Certbot writes `fullchain.pem` and `privkey.pem` under `/etc/letsencrypt/live/<hostname>/`. Create the TLS Secret in the same namespace as the ingress. This command also updates an existing secret during renewal.

```bash
domain=nimbus-ci-backend-aws.duckdns.org
sudo k3s kubectl -n default create secret tls nimbus-tls-new \
  --cert="/etc/letsencrypt/live/$domain/fullchain.pem" \
  --key="/etc/letsencrypt/live/$domain/privkey.pem" \
  --dry-run=client -o yaml | sudo k3s kubectl apply -f -
sudo k3s kubectl apply -f infra/k8s/ingress.yaml
sudo k3s kubectl -n default describe ingress nimbus-ingress
curl --fail-with-body "https://$domain/health"
```

Run the manifest apply from the repo root. The [Ingress manifest](../infra/k8s/ingress.yaml) sets both the routing host and TLS host to the DuckDNS name, uses `nimbus-tls-new`, and maps `/health` and `/api` to the API and `/ws` to the streamer. Keep the checked-in manifest aligned with any live edits so subsequent deploys preserve them.

Expect `{"status":"ok","service":"nimbus-api"}`. Manual DNS validation requires manual renewal unless you configure hooks. After obtaining the renewed certificate, reapply the Kubernetes TLS Secret so ingress picks up the renewed files.

## 7. Update Vercel and GitHub

| Setting | Deployed value |
| --- | --- |
| Vercel Production `NEXT_PUBLIC_API_URL` | `https://nimbus-ci-backend-aws.duckdns.org/api` |
| Vercel Production `NEXT_PUBLIC_STREAMER_URL` | `wss://nimbus-ci-backend-aws.duckdns.org/ws` |
| API `API_URL` in `nimbus-secrets` | `https://nimbus-ci-backend-aws.duckdns.org` |
| GitHub OAuth authorization callback | `https://nimbus-ci-backend-aws.duckdns.org/api/auth/github/callback` |
| Demo repo push webhook | `https://nimbus-ci-backend-aws.duckdns.org/api/webhooks/github` |

Redeploy Vercel after saving its variables. Restart `nimbus-api` after changing its Secret values and wait for the rollout. In GitHub, update the callback on the OAuth app with the same client ID that Nimbus uses. For the demo webhook, keep SSL verification enabled and send push events as JSON.

## 8. Verify the full path and recover after a restart

The worker needs `DATABASE_URL` to record job and run outcomes in addition to its Redis and Kafka settings. Older runs created before status persistence may still show queued. After deploying the updated worker, run `pnpm --filter worker reconcile:run <run-uuid>` from the monorepo with the worker's live database and Redis settings, or `pnpm run reconcile:run <run-uuid>` inside the worker container. It updates only that run's jobs with retained BullMQ completion or failure records. Jobs whose queue evidence was removed still need a new run.

The current EC2 worker and streamer use the temporary `nimbus-log-output-fix` ConfigMap. After deploying images that contain the log and status code, remove those file mounts so the worker uses the image's `worker.ts`. Otherwise the mounted file predates lifecycle updates.

1. Sign in from Vercel and confirm the repository list loads. This exercises OAuth and PostgreSQL.
2. Push a commit with a supported workflow file such as `nimbus-ci.yml`. Check GitHub's **Recent Deliveries**, then match the run's commit SHA in Nimbus.
3. Open a job while it runs. Verify live logs, the final status, and historical logs after a reload. Repeat with a failing command.
4. Check the Prometheus scrape and queue depth. If KEDA is installed, verify the scaler exists and watch worker replicas during a queued burst.

After stopping and starting EC2, compare the current public IPv4 with DuckDNS and the Actions `EC2_HOST` if it uses a raw IP. Retest HTTPS with the same hostname. Check that Supabase and Aiven are active. A paused database produced a pooler tenant/user error in the OAuth flow during this deployment. The API health endpoint only establishes API reachability, so use sign-in and a real workflow to check the dependencies.

If GHCR builds pass but **Deploy via SSH** fails, open that step's log and identify the first failing command. A successful image push and a running API can coexist with a failed deployment of the new commit.
