from pydantic import BaseModel
from datetime import datetime


# ---------- TaskDesign ----------

class TaskDesignCreate(BaseModel):
    task_name: str
    task_type: str = "mapping"
    task_description: str | None = None
    display_order: int = 0
    source_connection_name: str | None = None
    source_connection_type: str | None = None
    source_object: str | None = None
    target_connection_name: str | None = None
    target_connection_type: str | None = None
    target_object: str | None = None
    target_operation: str | None = None
    config_json: str | None = None
    status: str = "draft"


class TaskDesignUpdate(BaseModel):
    task_name: str | None = None
    task_type: str | None = None
    task_description: str | None = None
    display_order: int | None = None
    source_connection_name: str | None = None
    source_connection_type: str | None = None
    source_object: str | None = None
    target_connection_name: str | None = None
    target_connection_type: str | None = None
    target_object: str | None = None
    target_operation: str | None = None
    config_json: str | None = None
    status: str | None = None


class TaskDesignConfigUpdate(BaseModel):
    config_json: str


class TaskDesignResponse(BaseModel):
    id: str
    design_document_id: str
    display_order: int
    task_name: str
    task_type: str
    task_description: str | None
    source_connection_name: str | None
    source_connection_type: str | None
    source_object: str | None
    target_connection_name: str | None
    target_connection_type: str | None
    target_object: str | None
    target_operation: str | None
    config_json: str | None
    status: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


# ---------- TaskflowDesign ----------

class TaskflowDesignUpdate(BaseModel):
    taskflow_name: str
    description: str | None = None
    execution_trigger: str | None = None
    schedule_expression: str | None = None
    steps_json: str | None = None
    parameters_json: str | None = None
    error_handling_json: str | None = None
    notifications_json: str | None = None
    status: str = "draft"


class TaskflowDesignResponse(BaseModel):
    id: str
    design_document_id: str
    taskflow_name: str
    description: str | None
    execution_trigger: str | None
    schedule_expression: str | None
    steps_json: str | None
    parameters_json: str | None
    error_handling_json: str | None
    notifications_json: str | None
    status: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


# ---------- Auto-generate response ----------

class TaskGenerateResponse(BaseModel):
    tasks: list[TaskDesignResponse]
    taskflow: TaskflowDesignResponse | None
