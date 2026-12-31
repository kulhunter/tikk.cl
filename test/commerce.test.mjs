import test from 'node:test'
import assert from 'node:assert/strict'
import {product,fulfill,purchases,days30} from '../server/commerce.js'
function setup(sku){
 const item=product(sku),db=new Map()
 db.put=db.set
 db.put('order',{sku,token:'sample',mode:'sandbox',price:item.price})
 return [db,{commerceOrder:'order',amount:item.price,currency:'CLP',status:2}]
}
test('single game grants persistent download, separate from subscription and environment',()=>{
 const [db,v]=setup('penales')
 assert.ok(fulfill(db,'sandbox',v,'sample'))
 assert.deepEqual(purchases(db,'sandbox'),['penales'])
 assert.deepEqual(purchases(db,'production'),[])
 assert.equal(db.get('until-sandbox'),undefined)
})
test('renewal preserves time and ignores repeated callbacks',()=>{
 const [db,v]=setup('online')
 db.set('until-sandbox',15000)
 for(let i=0;i<3;i++)assert.ok(fulfill(db,'sandbox',v,'sample',10000))
 assert.equal(db.get('until-sandbox'),15000+days30)
 assert.deepEqual(purchases(db,'sandbox'),[])
})
test('expired subscription resumes at payment',()=>{
 const [db,v]=setup('online')
 db.set('until-sandbox',1000)
 fulfill(db,'sandbox',v,'sample',3000)
 assert.equal(db.get('until-sandbox'),3000+days30)
})
test('fail closed on mismatched payment, nonpaid status or unknown item',()=>{
 const [db,v]=setup('carrera')
 assert.equal(product('__proto__'),null)
 for(const patch of [{status:1},{status:3},{currency:'USD'},{commerceOrder:'other'},{amount:7990}])fulfill(db,'sandbox',{...v,...patch},'sample')
 fulfill(db,'production',v,'sample')
 fulfill(db,'sandbox',v,'wrong')
 assert.deepEqual(purchases(db,'sandbox'),[])
})
