import {betterAuth} from 'better-auth';
import {username,phoneNumber} from 'better-auth/plugins';
import {APIError} from 'better-auth/api';
import {fromNodeHeaders,toNodeHandler} from 'better-auth/node';

export function createAuth({pool,secret,baseURL,secure=true}) {
  if(!secret || secret.length<32)throw new Error('Authentication secret is not configured');
  const phoneLogin=phoneNumber({requireVerification:false,phoneNumberValidator:v=>/^\+[1-9]\d{7,14}$/.test(v)});
  const auth=betterAuth({
    secret,baseURL,basePath:'/api/auth',database:pool,
    trustedOrigins:[baseURL],
    emailAndPassword:{enabled:true,minPasswordLength:10,maxPasswordLength:128},
    user:{modelName:'heartlink_user',additionalFields:{phoneNumber:{type:'string',required:false,unique:true,input:true},phoneNumberVerified:{type:'boolean',required:false,defaultValue:false,input:false}}},
    session:{modelName:'heartlink_auth_session',expiresIn:604800,updateAge:86400,cookieCache:{enabled:false}},
    account:{modelName:'heartlink_account'},verification:{modelName:'heartlink_verification'},
    rateLimit:{enabled:true,storage:'database',modelName:'heartlink_rate_limit',window:60,max:60,
      customRules:{'/sign-up/email':{window:3600,max:5},'/sign-in/username':{window:60,max:8},'/sign-in/email':{window:60,max:8},'/sign-in/phone-number':{window:60,max:8}}},
    advanced:{useSecureCookies:secure,ipAddress:{ipAddressHeaders:['x-heartlink-client-ip']}},
    plugins:[username({minUsernameLength:3,maxUsernameLength:24,displayUsername:false,immutableUsername:true,
      usernameValidator:value=>/^[a-zA-Z0-9_]+$/.test(value)}),
      // Use Better Auth's phone/password endpoint; registration follows the explicitly chosen unverified-identifier policy.
      {id:'phone-password',endpoints:{signInPhoneNumber:phoneLogin.endpoints.signInPhoneNumber}}],
    databaseHooks:{user:{create:{before:async user=>{
      if(user.phoneNumber){
        if(!/^\+[1-9]\d{7,14}$/.test(user.phoneNumber))throw new APIError('BAD_REQUEST',{message:'请输入正确的手机号。'});
        const handle='p_'+user.phoneNumber.slice(1);
        return {data:{...user,username:handle,email:handle+'@accounts.heartlink.invalid',name:'手机用户',emailVerified:false,phoneNumberVerified:false}};
      }
      if(user.username){
        if(!/^[a-z0-9_]{3,24}$/.test(user.username)||user.username.startsWith('p_'))throw new APIError('BAD_REQUEST',{message:'账号格式不正确。'});
        return {data:{...user,email:user.username+'@accounts.heartlink.invalid',name:user.username,emailVerified:false,phoneNumberVerified:false}};
      }
      if(!user.email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email)||user.email.toLowerCase().endsWith('.invalid'))throw new APIError('BAD_REQUEST',{message:'请输入有效邮箱。'});
      return {data:{...user,email:user.email.toLowerCase(),name:'邮箱用户',emailVerified:false,phoneNumberVerified:false}};
    }}}},
  });
  const nodeHandler=toNodeHandler(auth);
  return {
    auth,
    route:async(req,res)=>{
      const path=new URL(req.url,baseURL).pathname;
      if(!['/api/auth/sign-up/email','/api/auth/sign-in/username','/api/auth/sign-in/email','/api/auth/sign-in/phone-number','/api/auth/sign-out','/api/auth/get-session'].includes(path)){
        res.writeHead(404,{'content-type':'application/json'});res.end(JSON.stringify({error:'Not found'}));return;
      }
      // This header is overwritten with the platform's connection address, never caller input.
      req.headers['x-heartlink-client-ip']=req.socket.remoteAddress || 'unknown';
      res.setHeader('cache-control','no-store');
      await nodeHandler(req,res);
    },
    user:async req=>{
      const session=await auth.api.getSession({headers:fromNodeHeaders(req.headers)});
      if(!session?.user)return null;const u=session.user;const email=u.email.endsWith('.invalid')?null:u.email;const phone=u.phoneNumber||null;return {id:u.id,username:phone?phone.slice(0,5)+'****'+phone.slice(-4):email?email.split('@')[0]+'@…':u.username,name:u.name,email,phoneNumber:phone};
    },
  };
}
