import { Router } from "express";
import { createProject, deleteProject, getProject, getPublicProjects, listProjects, publishProject, updateProjectFiles } from "../controllers/projectController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { chat } from "../controllers/chatController.js";

const projectRouter = Router();

projectRouter.get("/public/:id", getPublicProjects)

projectRouter.use(authMiddleware)

projectRouter.get("/:id", getProject);

projectRouter.post("/", createProject)

projectRouter.get("/", listProjects)

projectRouter.delete("/:id", deleteProject)

projectRouter.put("/:id/files", updateProjectFiles)

projectRouter.post("/:id/publish", publishProject)

projectRouter.post("/:id/chat", chat)

export default projectRouter;