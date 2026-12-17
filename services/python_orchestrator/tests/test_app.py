import unittest

from services.python_orchestrator.app import PlanRequest, plan_workflow


class WorkflowPlannerTests(unittest.TestCase):
    def test_plan_has_bounded_stages_and_dependency_links(self):
        plan = plan_workflow(PlanRequest(goal="Persist workflow state in PostgreSQL"))
        self.assertEqual(len(plan.tasks), 3)
        self.assertEqual(plan.tasks[0].depends_on, [])
        self.assertEqual(plan.tasks[2].depends_on, [f"{plan.workflow_id}:backend"])
        self.assertEqual(plan.tasks[-1].depends_on, [f"{plan.workflow_id}:backend"])
        self.assertTrue(all(task.status == "pending" for task in plan.tasks))

    def test_max_task_count_is_respected(self):
        plan = plan_workflow(PlanRequest(goal="Build a secure project workspace", max_tasks=2))
        self.assertEqual(len(plan.tasks), 2)

    def test_inventory_uses_specialized_plan_and_provided_id(self):
        plan = plan_workflow(PlanRequest(goal="Crear inventario", workflow_id="00000000-0000-4000-8000-000000000001"))
        self.assertEqual(len(plan.tasks), 6)
        self.assertEqual(plan.workflow_id, "00000000-0000-4000-8000-000000000001")
        self.assertEqual(plan.tasks[1].skill, "database-design")

    def test_whitespace_goal_is_rejected(self):
        with self.assertRaises(ValueError):
            plan_workflow(PlanRequest(goal="        "))


if __name__ == "__main__":
    unittest.main()
