export function createRealtimeAccess(pool){return async user=>{
 if(!user||typeof user==='string')return false;
 const identifiers=[];if(user.phoneNumber)identifiers.push('phone:'+user.phoneNumber);if(user.email)identifiers.push('email:'+user.email.toLowerCase());
 if(!identifiers.length)return false;
 const r=await pool.query("SELECT 1 FROM heartlink_realtime_allowlist WHERE kind||':'||identifier=ANY($1) LIMIT 1",[identifiers]);return r.rowCount>0;
};}

export function createUnlimitedAccess(pool){return async user=>{
 if(!user||typeof user==='string')return false;
 const identifiers=[];if(user.phoneNumber)identifiers.push('phone:'+user.phoneNumber);if(user.email)identifiers.push('email:'+user.email.toLowerCase());if(!identifiers.length)return false;
 const r=await pool.query("SELECT 1 FROM heartlink_realtime_allowlist WHERE unlimited=true AND kind||':'||identifier=ANY($1) LIMIT 1",[identifiers]);return r.rowCount>0;
};}
