from pydantic import BaseModel
from datetime import datetime


class InterfaceCreate(BaseModel):
    interface_id: str
    name: str
    description: str | None = None
    source_system_type: str
    target_system_type: str


class InterfaceResponse(BaseModel):
    id: str
    interface_id: str
    name: str
    description: str | None
    source_system_type: str
    target_system_type: str
    status: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
