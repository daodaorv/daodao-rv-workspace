import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { findSystemRoleDefinition } from '../src/services/system-role-service.js'
// Explicit, additive upgrade for the built-in local PC administrator only.
const url=new URL(process.env.DATABASE_URL ?? '')
if(!['127.0.0.1','localhost'].includes(url.hostname)||url.pathname!=='/daodao_dev') throw Error('仅允许本地 daodao_dev')
const db=new PrismaClient()
try {
  const codes=findSystemRoleDefinition('pc_admin')!.defaultPermissions.filter(p=>p.startsWith('handoff.'))
  await db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT roleCode FROM AdminRolePermission WHERE roleCode='pc_admin' FOR UPDATE`
    const row=await tx.adminRolePermission.findUnique({where:{roleCode:'pc_admin'}})
    if(!row) return // no override: built-in defaults already apply
    if(!Array.isArray(row.permissions)||!row.permissions.every(p=>typeof p==='string')) throw Error('权限格式异常')
    const missing=codes.filter(p=>!(row.permissions as string[]).includes(p))
    if(missing.length) await tx.adminRolePermission.update({where:{roleCode:'pc_admin'},data:{permissions:[...row.permissions as string[],...missing]}})
    console.log('本地 PC 管理员新增取还车权限数：',missing.length)
  })
} finally { await db.$disconnect() }
