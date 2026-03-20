from pydantic import BaseModel
from datetime import datetime


class DesignGenerateRequest(BaseModel):
    interface_id: str
    hearing_form_id: str


class FieldMappingResponse(BaseModel):
    id: str
    display_order: int
    source_field_name: str
    source_field_type: str | None
    source_field_length: str | None
    source_field_precision: str | None
    target_field_name: str
    target_field_type: str | None
    target_field_length: str | None
    target_field_precision: str | None
    transformation_logic: str | None
    transformation_type: str | None
    is_key_field: int
    is_required: int
    notes: str | None

    model_config = {"from_attributes": True}


class FieldMappingUpdate(BaseModel):
    source_field_name: str
    source_field_type: str | None = None
    source_field_length: str | None = None
    source_field_precision: str | None = None
    target_field_name: str
    target_field_type: str | None = None
    target_field_length: str | None = None
    target_field_precision: str | None = None
    transformation_logic: str | None = None
    transformation_type: str | None = "direct"
    is_key_field: int = 0
    is_required: int = 0
    notes: str | None = None


class DesignDocResponse(BaseModel):
    id: str
    interface_id: str
    version: int
    processing_method: str | None
    error_handling: str | None
    notes: str | None
    source_connection: str | None
    source_object: str | None
    source_fields: str | None
    target_connection: str | None
    target_object: str | None
    target_fields: str | None
    suggested_pattern: str | None
    pattern_id: str | None
    pattern_name: str | None
    task_type: str | None
    data_flow: str | None
    iics_components: str | None
    pattern_notes: str | None
    mermaid_diagram: str | None
    iics_detail: str | None = None
    source_file_properties: str | None = None
    target_file_properties: str | None = None
    status: str | None = "draft"
    source_status: str | None = "pending"
    target_status: str | None = "pending"
    source_submitted_at: datetime | None = None
    target_submitted_at: datetime | None = None
    mappings: list[FieldMappingResponse]
    created_at: datetime

    model_config = {"from_attributes": True}


class MappingsUpdateRequest(BaseModel):
    mappings: list[FieldMappingUpdate]
