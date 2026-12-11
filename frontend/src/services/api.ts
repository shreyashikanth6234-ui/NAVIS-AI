const API = import.meta.env.VITE_API_URL || 'http://localhost:8000';
export const getToken=()=>localStorage.getItem('navis_token');
export const setToken=(token:string)=>localStorage.setItem('navis_token',token);
export const clearToken=()=>localStorage.removeItem('navis_token');
export async function request(path:string, options:RequestInit={}){
  const headers:any={'Content-Type':'application/json',...(options.headers||{})}; const token=getToken(); if(token)headers.Authorization=`Bearer ${token}`;
  const response=await fetch(`${API}${path}`,{...options,headers}); const payload=await response.json().catch(()=>({detail:'Server returned an unreadable response'}));
  if(!response.ok)throw new Error(payload.detail||`Request failed (${response.status})`); return payload;
}
