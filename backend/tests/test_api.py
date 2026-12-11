from fastapi.testclient import TestClient
from app.main import app
client=TestClient(app)
def test_health():
    r=client.get('/api/health'); assert r.status_code==200 and r.json()['status']=='ok'
def test_register_login_and_assistant():
    email='test-navis-user@example.org'
    reg=client.post('/api/auth/register',json={'name':'Test User','email':email,'password':'safe-password-123','role':'user'})
    assert reg.status_code in (200,409)
    login=client.post('/api/auth/login',json={'email':email,'password':'safe-password-123'}); assert login.status_code==200
    headers={'Authorization':'Bearer '+login.json()['token']}
    assert client.get('/api/auth/me',headers=headers).status_code==200
    response=client.post('/api/assistant/message',headers=headers,json={'message':'hello'}); assert response.status_code==200 and 'reply' in response.json()
def test_location_validation():
    login=client.post('/api/auth/login',json={'email':'test-navis-user@example.org','password':'safe-password-123'}); headers={'Authorization':'Bearer '+login.json()['token']}
    bad=client.post('/api/location/update',headers=headers,json={'latitude':120,'longitude':1}); assert bad.status_code==422
