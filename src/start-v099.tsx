import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {SignInPage} from './signin-v099';
import {rootCallbackTarget} from './sso-callback-route.mjs';
import {workspaceApi} from './demo-store.mjs';
import {
  SIGNOUT_EVENT_KEY, clearLegacyEntry, corporateErrorMessage, corporateLoginPath,
  fetchCorporateSession, getCorporateUser, rememberCorporateIdentity, setCorporateUser,
} from './corporate-session.mjs';

let workspaceRequest:Promise<typeof import('../index')>|null=null;
const loadWorkspace=()=>workspaceRequest??=(import('../index').then(async module=>{
  await module.initializeWorkspace();return module;
}).catch(error=>{workspaceRequest=null;throw error;}));

function WelcomeGate(){
  const [Workspace,setWorkspace]=useState<React.ComponentType|null>(null);
  const [busy,setBusy]=useState(true),[error,setError]=useState('');
  const workspaceMounted=useRef(false);

  useEffect(()=>{
    let active=true,checking=false,expiryTimer:ReturnType<typeof setTimeout>;
    const abort=new AbortController();
    const url=new URL(location.href);
    const errorCode=url.searchParams.get('auth_error');
    if(errorCode){
      setError(corporateErrorMessage(errorCode));
      url.searchParams.delete('auth_error');
      history.replaceState(history.state,'',url.pathname+url.search+url.hash);
    }
    // The former welcome flag is deliberately ignored. Only the server can
    // authorize entry, including direct links and same-tab refreshes.
    try{sessionStorage.removeItem('nbdt_welcome_entered_v099');}catch{}

    const lock=(message='')=>{
      clearTimeout(expiryTimer);
      setCorporateUser(null);clearLegacyEntry();workspaceMounted.current=false;workspaceRequest=null;
      if(active){setWorkspace(null);setBusy(false);if(message)setError(message);}
    };
    const check=async()=>{
      if(!active||checking)return;
      checking=true;
      try{
        const session=await fetchCorporateSession(fetch,abort.signal);
        if(!active)return;
        if(!session){lock(workspaceMounted.current?'Your session has ended. Please sign in again.':'');return;}
        const previous=getCorporateUser();
        if(previous&&previous.id!==session.user.id.toLowerCase()){
          lock('The signed-in account has changed. Please sign in again.');
          return;
        }
        rememberCorporateIdentity(session.user);
        clearLegacyEntry();
        const {user,storageMode}=await workspaceApi('identity');
        if(!active)return;
        if(user.id.toLowerCase()!==session.user.id.toLowerCase())throw Error('Corporate identity mismatch.');
        if(previous?.storageMode&&previous.storageMode!==(storageMode||'shared')){location.reload();return;}
        setCorporateUser({...session.user,...user,id:user.id.toLowerCase(),storageMode:storageMode||'shared'});
        window.dispatchEvent(new Event('nbdt-role'));
        clearTimeout(expiryTimer);
        expiryTimer=setTimeout(()=>lock('Your session has expired. Please sign in again.'),session.expiresAt-Date.now());
        if(!/^\/signin\/?$/.test(location.pathname)&&!workspaceMounted.current){
          const module=await loadWorkspace();
          if(!active||getCorporateUser()?.id!==session.user.id.toLowerCase())return;
          workspaceMounted.current=true;
          setWorkspace(()=>module.Workspace);
        }
      }catch(e){
        if(active)lock(e instanceof Error?e.message:'Corporate sign-in is unavailable. Please try again.');
      }finally{checking=false;if(active)setBusy(false);}
    };
    const onVisible=()=>{if(document.visibilityState==='visible')void check();};
    const onStorage=(event:StorageEvent)=>{if(event.key===SIGNOUT_EVENT_KEY)lock('You have signed out. Please sign in again.');};
    void check();
    const interval=setInterval(()=>void check(),60000);
    window.addEventListener('focus',onVisible);
    window.addEventListener('pageshow',onVisible);
    window.addEventListener('storage',onStorage);
    document.addEventListener('visibilitychange',onVisible);
    return()=>{
      active=false;abort.abort();clearInterval(interval);clearTimeout(expiryTimer);
      window.removeEventListener('focus',onVisible);window.removeEventListener('pageshow',onVisible);
      window.removeEventListener('storage',onStorage);document.removeEventListener('visibilitychange',onVisible);
    };
  },[]);

  const signIn=()=>{
    clearLegacyEntry();setBusy(true);setError('');
    location.assign(corporateLoginPath(location.href));
  };
  return Workspace?<Workspace/>:<SignInPage onEnter={signIn} busy={busy} error={error}/>;
}

// Forward an OAuth response even if the host serves static HTML before rewrites.
const callbackTarget=rootCallbackTarget(location.href);
if(callbackTarget){
  location.replace(callbackTarget);
}else if(/^\/api\/auth\/callback\/?$/.test(location.pathname)){
  location.replace('/signin?auth_error=callback_unavailable');
}else{
  createRoot(document.getElementById('root')!).render(<WelcomeGate/>);
}
