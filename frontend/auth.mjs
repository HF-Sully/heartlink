import {createAuthClient} from 'better-auth/client';
import {usernameClient,phoneNumberClient} from 'better-auth/client/plugins';
export const authClient=createAuthClient({plugins:[usernameClient(),phoneNumberClient()]});
export async function accountStatus(){const r=await fetch('/api/me',{cache:'no-store'});if(r.status===401)return null;if(!r.ok)throw new Error('账户服务暂时不可用，请稍后重试。');return r.json();}
export function normalizePhone(input){const value=input.replace(/[\s()-]/g,'');if(/^1[3-9]\d{9}$/.test(value))return '+86'+value;if(/^\+[1-9]\d{7,14}$/.test(value))return value;throw new Error('请输入 11 位中国大陆手机号，或带国家区号的完整手机号。');}
export function signup(identifier,password,kind='phone'){
 if(kind==='phone'){const phoneNumber=normalizePhone(identifier),username='p_'+phoneNumber.slice(1);return authClient.signUp.email({username,phoneNumber,name:'手机用户',email:username+'@accounts.heartlink.invalid',password});}
 if(kind==='email')return authClient.signUp.email({name:'邮箱用户',email:identifier.trim().toLowerCase(),password});
 throw new Error('新账号请使用手机号或邮箱注册。');
}
export function login(identifier,password,kind='phone'){
 if(kind==='phone')return authClient.signIn.phoneNumber({phoneNumber:normalizePhone(identifier),password});
 if(kind==='email')return authClient.signIn.email({email:identifier.trim().toLowerCase(),password});
 return authClient.signIn.username({username:identifier.trim().toLowerCase(),password});
}
export function logout(){return authClient.signOut();}
