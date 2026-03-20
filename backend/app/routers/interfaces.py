from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.interface import Interface
from app.schemas.interface import InterfaceCreate, InterfaceResponse

router = APIRouter(prefix="/api/interfaces", tags=["interfaces"])


@router.get("", response_model=list[InterfaceResponse])
def list_interfaces(status: str | None = None, db: Session = Depends(get_db)):
    query = db.query(Interface)
    if status:
        query = query.filter(Interface.status == status)
    return query.order_by(Interface.created_at.desc()).all()


@router.post("", response_model=InterfaceResponse, status_code=201)
def create_interface(data: InterfaceCreate, db: Session = Depends(get_db)):
    existing = db.query(Interface).filter(Interface.interface_id == data.interface_id).first()
    if existing:
        raise HTTPException(400, f"インターフェースID '{data.interface_id}' は既に存在します")
    iface = Interface(**data.model_dump())
    db.add(iface)
    db.commit()
    db.refresh(iface)
    return iface


@router.get("/{id}", response_model=InterfaceResponse)
def get_interface(id: str, db: Session = Depends(get_db)):
    iface = db.get(Interface, id)
    if not iface:
        raise HTTPException(404, "インターフェースが見つかりません")
    return iface


@router.put("/{id}", response_model=InterfaceResponse)
def update_interface(id: str, data: InterfaceCreate, db: Session = Depends(get_db)):
    iface = db.get(Interface, id)
    if not iface:
        raise HTTPException(404, "インターフェースが見つかりません")
    for key, val in data.model_dump().items():
        setattr(iface, key, val)
    db.commit()
    db.refresh(iface)
    return iface


@router.delete("/{id}", status_code=204)
def delete_interface(id: str, db: Session = Depends(get_db)):
    iface = db.get(Interface, id)
    if not iface:
        raise HTTPException(404, "インターフェースが見つかりません")
    db.delete(iface)
    db.commit()
