export const titles={carrera:'Ruta Turbo',penales:'Al ángulo',orbita:'Órbita 9',caribe:'Operación Caribe'}
export const days30=30*24*3600*1000
export function product(sku){
 if(sku==='online')return {sku,price:7990,subject:'Tikk online · 30 días'}
 if(typeof sku==='string'&&Object.hasOwn(titles,sku))return {sku,price:9990,subject:'Tikk · Descarga '+titles[sku]}
 return null
}
export function purchases(store,mode){
 return Object.keys(titles).filter(game=>!!store.get('game-'+mode+'-'+game))
}
export function fulfill(store,mode,v,token,now=Date.now()){
 const order=store.get(v.commerceOrder)
 const item=product(order?.sku??'online')
 if(!order||!item||order.token!==token||mode!==order.mode||Number(v.amount)!==(order.price??item.price)||v.currency!=='CLP')return false
 if(Number(v.status)!==2||order.paid)return true
 store.put(v.commerceOrder,{...order,paid:true,paidAt:now})
 if(item.sku==='online')store.put('until-'+mode,Math.max(now,store.get('until-'+mode)||0)+days30)
 else store.put('game-'+mode+'-'+item.sku,v.commerceOrder)
 return true
}
