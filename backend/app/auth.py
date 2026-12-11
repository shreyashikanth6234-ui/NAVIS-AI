from fastapi import Depends, HTTPException
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from app.database import get_db
from app.core.security import decode_token
from app.models import User
bearer = HTTPBearer(auto_error=False)
def current_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)):
    if not credentials: raise HTTPException(401, "Please sign in")
    data = decode_token(credentials.credentials)
    if not data: raise HTTPException(401, "Invalid or expired session")
    user = db.get(User, data.get("sub"))
    if not user: raise HTTPException(401, "Account not found")
    return user
