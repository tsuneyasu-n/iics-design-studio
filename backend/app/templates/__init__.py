from app.templates.salesforce import SALESFORCE_QUESTIONS
from app.templates.database import DATABASE_QUESTIONS
from app.templates.csv_file import CSV_QUESTIONS
from app.templates.rest_api import REST_API_QUESTIONS

SYSTEM_TEMPLATES = {
    "salesforce": SALESFORCE_QUESTIONS,
    "database": DATABASE_QUESTIONS,
    "csv": CSV_QUESTIONS,
    "rest_api": REST_API_QUESTIONS,
}

SYSTEM_TYPE_LABELS = {
    "salesforce": "Salesforce",
    "database": "リレーショナルDB",
    "csv": "CSV/ファイル",
    "rest_api": "REST API",
}
