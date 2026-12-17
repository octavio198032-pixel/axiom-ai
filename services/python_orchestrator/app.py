from __future__ import annotations

import re
from typing import Literal
from uuid import UUID, uuid4

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="AXIOM Python Orchestrator", version="0.1.0")


class PlanRequest(BaseModel):
    goal: str = Field(min_length=8, max_length=2_000)
    mode: Literal["automatic", "supervised", "manual"] = "automatic"
    max_tasks: int = Field(default=8, ge=1, le=20)
    workflow_id: UUID | None = None


class PlannedTask(BaseModel):
    id: str
    title: str
    skill: str
    agent_id: str
    depends_on: list[str] = Field(default_factory=list)
    status: Literal["pending"] = "pending"


class PlanResponse(BaseModel):
    workflow_id: str
    goal: str
    mode: str
    tasks: list[PlannedTask]


def plan_workflow(request: PlanRequest) -> PlanResponse:
    """Build a deterministic, bounded plan; execution remains in the Node control plane."""
    goal = request.goal.strip()
    if not goal:
        raise ValueError("goal must not be blank")

    workflow_id = str(request.workflow_id or uuid4())
    if re.search(r"inventario|inventory", goal, re.IGNORECASE):
        stages = [
            ("architecture", "Diseñar arquitectura de inventario", "architecture-design", "solution-architect", []),
            ("database", "Diseñar modelo de datos", "database-design", "database-specialist", ["architecture"]),
            ("backend", "Construir API de inventario", "backend-development", "backend-engineer", ["database"]),
            ("frontend", "Construir interfaz", "frontend-development", "frontend-engineer", ["architecture"]),
            ("testing", "Validar funcionalidad e integración", "testing", "independent-tester", ["backend", "frontend"]),
            ("security", "Validar seguridad y aislamiento", "security-analysis", "security-validator", ["backend", "database"]),
        ]
    else:
        stages = [
            ("architecture", "Definir arquitectura y alcance", "architecture-design", "solution-architect", []),
            ("backend", "Implementar el cambio aprobado", "backend-development", "backend-engineer", ["architecture"]),
            ("testing", "Validar funcionalidad y seguridad", "testing", "independent-tester", ["backend"]),
        ]
    stages = stages[: request.max_tasks]
    tasks = [
        PlannedTask(
            id=f"{workflow_id}:{key}",
            title=title,
            skill=skill,
            agent_id=agent,
            depends_on=[f"{workflow_id}:{dependency}" for dependency in dependencies],
        )
        for key, title, skill, agent, dependencies in stages
    ]
    return PlanResponse(workflow_id=workflow_id, goal=goal, mode=request.mode, tasks=tasks)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "python-orchestrator"}


@app.post("/v1/workflows/plan", response_model=PlanResponse)
def create_plan(request: PlanRequest) -> PlanResponse:
    try:
        return plan_workflow(request)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
