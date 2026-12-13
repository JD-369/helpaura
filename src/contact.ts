// Work on a copy only. Never replace the user's message with a decoded number.
export const contactWarning='Phone numbers aren’t allowed in chat. Please use HelpAura messaging or in-app calls.'
const digitWords=[
  'zero','one','two','three','four','five','six','seven','eight','nine','oh','nought','won','too','to','for','ate',
  'shunya','ek','do','teen','char','chaar','paanch','panch','chhe','saat','aath','nau',
  'poojyam','onnu','randu','moonnu','naalu','anchu','aaru','ezhu','ettu','onpathu',
  'പൂജ്യം','ഒന്ന്','രണ്ട്','മൂന്ന്','നാല്','അഞ്ച്','ആറ്','ഏഴ്','എട്ട്','ഒമ്പത്',
  'शून्य','एक','दो','तीन','चार','पांच','छह','सात','आठ','नौ'
].sort((a,b)=>b.length-a.length)
const digitToken=new RegExp('double|triple|'+digitWords.join('|')+'|[qwertyuiop]|\\p{Nd}','uy')
function contactShape(raw:string){
  const text=raw.normalize('NFKC').toLowerCase().replace(/[\p{Cf}\uFE0F\u20E3]/gu,'')
  const parts=text.match(/[\p{L}\p{M}]+|\p{Nd}+|[+]/gu)||[]
  let stream='',repeat=1
  for(const word of parts){
    if(word==='+'){stream+='+';continue}
    if(word==='plus'){stream+='+';continue}
    // Don't combine ordinary words typed on the top row into apparent numbers.
    if(/^(you|your|our|we|were|yet|it|type|typewriter|put|out|try|pretty|power|wire|quote|write|report|repair|quiet|quite|wait|up|or|pipe|perfect|property|proper|toilet|o[uk]r)$/.test(word)){
      stream+=' ';continue
    }
    let digits='',position=0
    while(position<word.length){
      digitToken.lastIndex=position
      const token=digitToken.exec(word)?.[0]
      if(!token)break
      position=digitToken.lastIndex
      if(token==='double'||token==='triple'){repeat=token==='double'?2:3;continue}
      digits+=(/\p{Nd}/u.test(token)?'#':token.length===1?'k':'d').repeat(repeat)
      repeat=1
    }
    if(position===word.length)stream+=digits
    else{stream+=' ';repeat=1}
  }
  return stream
}
export function containsPhone(message:string,previous:string[]=[]){
  if(!message.trim())return false
  const shape=contactShape(message)
  // Interrupted numbers, international prefixes, top-row key substitutions and spelled-out digits.
  const blocked=(s:string)=>/\+[k#d]{7,}|[k#d]{10,}/.test(s)
  if(blocked(shape)||((message.normalize('NFKC').match(/\p{Nd}/gu)||[]).length>=10))return true
  // Common lookalikes interspersed with digits, e.g. O for zero or l for one.
  if(/(?=(?:[oilzsbqwertyup]*\p{Nd}){4})[oilzsbqwertyup\p{Nd}]{10,}/iu.test(message.normalize('NFKC').replace(/[\p{P}\p{Z}\p{Cf}]/gu,'')))return true
  if(!/^[+k#d]/.test(shape))return false
  let prefix=''
  for(const part of previous.slice(-10).reverse()){
    const tail=contactShape(part).match(/[+k#d]+$/)?.[0]
    if(!tail)break
    prefix=tail+prefix
    if(blocked(prefix+shape))return true
    if(contactShape(part)!==tail)break
  }
  return false
}
