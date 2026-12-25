import { Router } from "express";
import {
  createRepositoryController,
  getRepositoriesController,
  getRepositoryController,
} from "../controllers/repository.controller.js";
import { validateBody } from "../middlewares/validate.js";
import { createRepositorySchema } from "../schemas/repository.schema.js";

import { requireAuth } from "../middlewares/auth.middleware.js";

const router: Router = Router();

router.post(
  "/",
  requireAuth,
  validateBody(createRepositorySchema),
  createRepositoryController,
);

router.get("/", requireAuth, getRepositoriesController);
router.get("/:id", requireAuth, getRepositoryController);

export default router;
