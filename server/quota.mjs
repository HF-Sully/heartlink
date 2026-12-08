export class QuotaError extends Error {constructor(message,status=429){super(message);this.status=status;}}
const number=(value,fallback,min,max)=>{const n=Number(value);return Number.isInteger(n)&&n>=min&&n<=max?n:fallback;};
export const limitsFrom=env=>({dailySessions:number(env.HEARTLINK_DAILY_SESSIONS,2,1,20),sessionSeconds:number(env.HEARTLINK_SESSION_SECONDS,60,10,600),unlimitedSessionSeconds:number(env.HEARTLINK_UNLIMITED_SESSION_SECONDS,1200,60,1500),siteDailySeconds:number(env.HEARTLINK_SITE_DAILY_SECONDS,600,60,36000),maxConcurrent:number(env.HEARTLINK_MAX_CONCURRENT,2,1,8)});
export function createQuota(pool,limits=limitsFrom({})) {
  const duration=unlimited=>unlimited?(limits.unlimitedSessionSeconds||1200):limits.sessionSeconds;
  async function transaction(fn){const c=await pool.connect();try{await c.query('BEGIN');const result=await fn(c);await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
  async function status(user,unlimited=false){
    const rows=await pool.query("SELECT scope,connections,seconds FROM heartlink_daily_usage WHERE day=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date AND scope=ANY($1)",[[user,'site']]);
    const own=rows.rows.find(r=>r.scope===user),site=rows.rows.find(r=>r.scope==='site');
    return {unlimited,dailySessions:limits.dailySessions,remainingSessions:unlimited?null:Math.max(0,limits.dailySessions-(own?.connections||0)),sessionSeconds:duration(unlimited),siteAvailable:unlimited||limits.siteDailySeconds-(site?.seconds||0)>=limits.sessionSeconds,resetTimezone:'Asia/Shanghai'};
  }
  async function reserve(user,unlimited=false){return transaction(async c=>{
    const {rows:[{day}]}=await c.query("SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date::text AS day");
    await c.query('INSERT INTO heartlink_daily_usage(day,scope) VALUES ($1,$2),($1,$3) ON CONFLICT DO NOTHING',[day,'site',user]);
    const {rows:[site]}=await c.query('SELECT * FROM heartlink_daily_usage WHERE day=$1 AND scope=$2 FOR UPDATE',[day,'site']);
    const {rows:[own]}=await c.query('SELECT * FROM heartlink_daily_usage WHERE day=$1 AND scope=$2 FOR UPDATE',[day,user]);
    if(!unlimited&&own.connections>=limits.dailySessions)throw new QuotaError('今天的实时体验次数已用完，明天再来。剧情模式可以继续游玩。');
    if(!unlimited&&site.seconds+limits.sessionSeconds>limits.siteDailySeconds)throw new QuotaError('今天的实时体验总额度已用完，明天再来。剧情模式仍可游玩。');
    const {rows:active}=await c.query("SELECT user_id FROM heartlink_live_sessions WHERE state IN ('preparing','active') AND expires_at>CURRENT_TIMESTAMP");
    if(active.some(r=>r.user_id===user))throw new QuotaError('你已有一段实时互动，请先结束后再连接。',409);
    if(active.length>=limits.maxConcurrent)throw new QuotaError('当前实时席位已满，请稍后重试。');
    const id=crypto.randomUUID(),seconds=duration(unlimited);
    await c.query("INSERT INTO heartlink_live_sessions(id,user_id,day,seconds,exempt_from_quota,state,expires_at) VALUES ($1,$2,$3,$4,$5,'preparing',CURRENT_TIMESTAMP+INTERVAL '140 seconds')",[id,user,day,seconds,unlimited]);
    await c.query('UPDATE heartlink_daily_usage SET connections=connections+1,seconds=seconds+$1 WHERE day=$2 AND scope=ANY($3)',[seconds,day,unlimited?[user]:['site',user]]);
    return {id,seconds};
  });}
  async function activate(id,user,provider){await pool.query("UPDATE heartlink_live_sessions SET state='active',provider_id=$3,expires_at=CURRENT_TIMESTAMP+INTERVAL '140 seconds' WHERE id=$1 AND user_id=$2 AND state='preparing'",[id,user,provider]);}
  async function claim(id,user,provider){const r=await pool.query("UPDATE heartlink_live_sessions SET connected_at=CURRENT_TIMESTAMP,expires_at=CURRENT_TIMESTAMP+INTERVAL '100 seconds' WHERE id=$1 AND user_id=$2 AND provider_id=$3 AND state='active' AND connected_at IS NULL AND expires_at>CURRENT_TIMESTAMP RETURNING seconds",[id,user,provider]);return r.rows[0]?.seconds||null;}
  async function start(id,user){const r=await pool.query("UPDATE heartlink_live_sessions SET expires_at=CURRENT_TIMESTAMP+(seconds*INTERVAL '1 second') WHERE id=$1 AND user_id=$2 AND state='active' AND expires_at>CURRENT_TIMESTAMP RETURNING expires_at",[id,user]);if(!r.rows[0])throw new QuotaError('实时连接已过期，请重新连接。',409);return new Date(r.rows[0].expires_at).getTime();}
  async function finish(id,user){await pool.query("UPDATE heartlink_live_sessions SET state='ended',expires_at=CURRENT_TIMESTAMP WHERE id=$1 AND user_id=$2 AND state IN ('preparing','active')",[id,user]);}
  async function release(id,user){return transaction(async c=>{
    const {rows:[r]}=await c.query("UPDATE heartlink_live_sessions SET state='failed',expires_at=CURRENT_TIMESTAMP WHERE id=$1 AND user_id=$2 AND state='preparing' RETURNING day,seconds,exempt_from_quota",[id,user]);
    if(r)await c.query('UPDATE heartlink_daily_usage SET connections=GREATEST(0,connections-1),seconds=GREATEST(0,seconds-$1) WHERE day=$2 AND scope=ANY($3)',[r.seconds,r.day,r.exempt_from_quota?[user]:['site',user]]);
  });}
  return {status,reserve,activate,claim,start,finish,release,limits};
}
