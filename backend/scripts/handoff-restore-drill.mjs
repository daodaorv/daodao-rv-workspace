// Run from backend/: node scripts/handoff-restore-drill.mjs (local disposable databases only).
import 'dotenv/config'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'
import { createIsolatedDatabaseName, withTemporaryDatabase } from '../../scripts/isolated-http-test.lib.mjs'

const base = new URL(process.env.DATABASE_URL)
const run = `finance-${Date.now()}`
const bin = process.env.MYSQL_BIN_DIR || (process.platform === 'win32' ? 'C:/Program Files/MySQL/MySQL Server 8.4/bin' : '')
const command = name => join(bin, name + (process.platform === 'win32' ? '.exe' : ''))
async function isolated(suffix, fn) {
  const name = createIsolatedDatabaseName(run + suffix)
  const url = new URL(base); url.pathname = '/' + name
  return withTemporaryDatabase(url.href, name, PrismaClient, async () => {
    const db = new PrismaClient({ datasources: { db: { url: url.href } } })
    try { return await fn(db, name, url) } finally { await db.$disconnect() }
  })
}
const snapshot = async db => ({ orders: await db.handoffServiceOrder.findMany({orderBy:{id:'asc'}}), lines: await db.handoffServiceLine.findMany({orderBy:{id:'asc'}}), ledger: await db.handoffFinanceEntry.findMany({orderBy:{id:'asc'}}) })
await isolated('a', async (db, name, url) => {
  execFileSync(process.execPath, [createRequire(import.meta.url).resolve('prisma/build/index.js'),'migrate','deploy'], {env:{...process.env,DATABASE_URL:url.href},stdio:'pipe'})
  await db.city.create({data:{id:'test-city',name:'test'}})
  await db.store.create({data:{id:'test-store',cityId:'test-city',name:'test',address:'test',phone:'test',latitude:0,longitude:0,businessHours:'test',images:[],facilities:[],services:[]}})
  await db.handoffProject.create({data:{code:'restore-test',currentVersion:1,revisions:{create:{version:1,name:'test',acceptance:'test',unit:'test',trigger:'manual',externalCents:100,storeCents:50,actorId:'test'}}}})
  await db.handoffServiceOrder.create({data:{source:'external',vehiclePlate:'TEST',creatorId:'test',requestKey:'restore',requestHash:'a'.repeat(64),lines:{create:{id:'test-line',storeId:'test-store',projectCode:'restore-test',projectVersion:1,status:'completed'}}}})
  await db.handoffFinanceEntry.createMany({data:[{lineId:'test-line',kind:'accrual',accrualVersion:1,payerDelta:100,storeDelta:50,platformDelta:50},{lineId:'test-line',kind:'receipt',receivedDelta:100},{lineId:'test-line',kind:'payout',paidDelta:50}]})
  const before = await snapshot(db)
  assert.deepEqual([before.orders.length,before.lines.length,before.ledger.length],[1,1,3])
  const args = ['--no-defaults','--protocol=TCP','-h',url.hostname,'-P',url.port || '3306','-u',decodeURIComponent(url.username)]
  const opts = {env:{...process.env,MYSQL_PWD:decodeURIComponent(url.password)},maxBuffer:32*1024*1024,stdio:['pipe','pipe','pipe']}
  const dump = execFileSync(command('mysqldump'),[...args,'--single-transaction','--no-tablespaces','--set-gtid-purged=OFF',name],opts)
  await isolated('b', async (restored, target) => {
    const restoreStart = performance.now()
    execFileSync(command('mysql'),[...args,target],{...opts,input:dump})
    const restoreMs = Math.round(performance.now() - restoreStart)
    const after = await snapshot(restored)
    assert.deepEqual(after,before)
    console.log(JSON.stringify({scope:'local-disposable',source:name,target,dumpBytes:dump.length,restoreMs,orders:after.orders.length,lines:after.lines.length,ledgerEntries:after.ledger.length,receivedCents:after.ledger.reduce((sum,row)=>sum+row.receivedDelta,0),paidCents:after.ledger.reduce((sum,row)=>sum+row.paidDelta,0)}))
    console.log('PASS: restored complete order, service line and all three ledger records')
  })
})


