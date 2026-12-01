import React from 'react';
import {Database,Download} from 'lucide-react';
import {getCorporateUser} from './corporate-session.mjs';
import {downloadLocalProjectBackup} from './demo-store.mjs';
export function StorageSetupNotice(){
 if(getCorporateUser()?.storageMode!=='preview')return null;
 return <aside aria-label="Shared storage setup" className="nb132-storage-notice"><Database size={16} aria-hidden="true"/><div><strong>Shared storage setup required</strong><span>Corporate SSO is active. Existing browser records are read-only until the shared database is connected.</span></div><button type="button" onClick={()=>downloadLocalProjectBackup()}><Download size={15}/> Export local backup</button></aside>;
}
