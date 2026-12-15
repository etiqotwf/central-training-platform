// Arabic personal-name matching: normalization, compound-token equivalence and safe truncation.
'use strict';
function normalizeText(v){return String(v??'').toLocaleLowerCase().normalize('NFKD')
 .replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/[ؤئ]/g,'ء')
 .replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/[ـًٌٍَُِّْٰ]/g,'')
 .replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim()}
function personNorm(v){let raw=String(v??'').trim(),previous='';while(raw!==previous){previous=raw;raw=raw.replace(/^\s*(?:(?:م\s*[/.\-]\s*)|(?:م\s+)|(?:(?:ال)?مهندس(?:ة)?\s+)|(?:السيد|السيدة|الأستاذ|الاستاذ|دكتور|دكتورة|د\s*[/.]? )\s*)/u,'').trim()}return normalizeText(raw)}
function personTokens(v){return personNorm(v).split(' ').filter(Boolean)}
function tokenVariants(tokens){let variants=[[]];for(const token of tokens){const next=variants.map(a=>[...a,token]);for(let i=0;i<variants.length;i++){const a=variants[i];if(a.length){const merged=[...a.slice(0,-1),a[a.length-1]+token];next.push(merged)}}variants=next.slice(0,256)}return variants}
function canonicalPersonKey(v){const tokens=personTokens(v);if(!tokens.length)return '';return tokenVariants(tokens).sort((a,b)=>a.length-b.length||a.join(' ').localeCompare(b.join(' ')))[0].join(' ')}
function samePersonVariant(a,b){const A=personTokens(a),B=personTokens(b);if(!A.length||!B.length)return false;const keys=new Set(tokenVariants(A).map(x=>x.join('\u0001')));return tokenVariants(B).some(x=>keys.has(x.join('\u0001')))}
function identityMatch(query,name){
 const q=personTokens(query),n=personTokens(name);if(q.length<3||n.length<3)return {match:false,score:0,reason:'insufficient-name'};
 // Allow adjacent Arabic compound components to be joined/split, e.g. عبد الحميد / عبدالحميد.
 const qv=tokenVariants(q),nv=tokenVariants(n);let best=null;
 for(const a of qv)for(const b of nv){let common=0;while(common<a.length&&common<b.length&&a[common]===b[common])common++;
  // Permit a three-written-token short form such as "ربيع عبد الغفار"
  // to match its joined-compound form "ربيع عبدالغفار".
  if(common<2||Math.min(q.length,n.length)<3)continue;
  const shorter=Math.min(a.length,b.length),longer=Math.max(a.length,b.length);
  if(common!==shorter)continue; // only a complete prefix of the shorter normalized name is acceptable
  const exact=a.length===b.length;
  const score=exact?1:(shorter/longer>=.66?.94:.90);
  const reason=exact?'full-name-normalized':(a.length<b.length?'database-name-truncated':'target-name-truncated');
  if(!best||score>best.score)best={match:true,score,reason,common_tokens:common};
 }
 return best||{match:false,score:0,reason:'different-core-name'};
}
module.exports={normalizeText,personNorm,personTokens,identityMatch,canonicalPersonKey,samePersonVariant};
