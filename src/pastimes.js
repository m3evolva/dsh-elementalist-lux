// Manual requests are independent of automatic idle behavior.
export const pastimes=[
 ['play','Play with light','玩光球',/^(play|orb|light orb|play with light|play with (?:a )?(?:light )?orb|玩|玩耍|光球|玩光球)$/i,'Watch the light dance between my hands.','看，光球在我的双手之间跳舞。'],
 ['nap','Take a nap','打个盹',/^(nap|take a nap|打盹|打个盹)$/i,'Just a short rest.','我眯一小会儿。']
]
export function idleChoices(random=Math.random){
 let pool=[],last
 return ()=>{
  if(!pool.length)pool=['play','nap','look','listen','trace','spin','flourish']
  let index=Math.floor(random()*pool.length)
  if(pool[index]===last&&pool.length>1)index=(index+1)%pool.length
  last=pool.splice(index,1)[0]
  return last
 }
}
