import {isStreakEnd} from '@tokioapp/connector';
const validHandle=v=>{
 const s=String(v??'').trim().replace(/^@/,'').toLowerCase();
 return /^[a-z0-9._]{2,24}$/.test(s)&&!['undefined','null','unknown','0','anonymous'].includes(s)?s:'';
};
const numericId=v=>{
 if(typeof v==='number'&&!Number.isSafeInteger(v))return '';
 const s=String(v??'').trim();return /^[1-9]\d{0,24}$/.test(s)?s:'';
};
/** Never identify by nickname, a host ID, or the default numeric "0". Prefer a
 *  distinct @handle even if the upstream numeric IDs collide. */
export function normalize(type,msg){
 if(!msg)return null;
 if(type==='member'&&!(msg.actionId===1||(msg.actionId===0&&!msg.operator&&!msg.isSetToAdmin)))return null;
 const u=msg.user;
 if(!u)return null;
 const handle=[u.displayId,u.uniqueId,u.username].map(validHandle).find(Boolean)||'';
 const accountId=[u.userId,u.idStr,u.id_str,u.id].map(numericId).find(Boolean)||'';
 if(!handle&&!accountId)return null;
 const userId=handle?'tt:handle:'+handle:'tt:id:'+accountId;
 const name=handle||String(u.nickname||'').trim().slice(0,40)||'Viajero '+accountId.slice(-5);
 const eventType=type==='member'?'join':type;
 const msgId=String(msg.common?.msgId??msg.msgId??'').trim();
 const id=msgId&&msgId!=='0'?eventType+':'+userId+':'+msgId:undefined;
 const base={type:eventType,userId,accountId,handle,name,id};
 if(type==='gift')return isStreakEnd(msg)?{...base,count:msg.repeatCount||1,giftName:msg.gift?.name}:null;
 if(type==='like')return {...base,count:msg.count||1};
 if(type==='chat')return {...base,comment:msg.content||''};
 if(type==='share')return {...base,count:msg.shareCount||1};
 if(type==='follow'||type==='member')return base;
 return null;
}
