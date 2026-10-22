CREATE TABLE "ApprovalFlow" (
  "id" TEXT NOT NULL,
  "roleCode" TEXT NOT NULL,
  "roleName" TEXT NOT NULL,
  "targetUserType" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 1,
  "consensusType" TEXT NOT NULL DEFAULT 'all',
  "slaHours" INTEGER,
  "escalationRoleCode" TEXT,
  "createdById" TEXT,
  "updatedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ApprovalFlow_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ApprovalFlowNode" (
  "id" TEXT NOT NULL,
  "flowId" TEXT NOT NULL,
  "stepCode" TEXT NOT NULL,
  "stepName" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "approverRoleCode" TEXT NOT NULL,
  "approverRoleCodes" JSONB NOT NULL,
  "required" BOOLEAN NOT NULL DEFAULT true,
  "requiredApprovals" INTEGER NOT NULL DEFAULT 1,
  "consensusType" TEXT NOT NULL DEFAULT 'all',
  "slaHours" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ApprovalFlowNode_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ApprovalFlowInstance" (
  "id" TEXT NOT NULL,
  "flowId" TEXT NOT NULL,
  "roleCode" TEXT NOT NULL,
  "roleName" TEXT NOT NULL,
  "targetUserType" TEXT NOT NULL,
  "flowVersion" INTEGER NOT NULL,
  "businessType" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "startedById" TEXT,
  "completedAt" TIMESTAMP(3),
  "slaDueAt" TIMESTAMP(3),
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ApprovalFlowInstance_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ApprovalFlowInstanceNode" (
  "id" TEXT NOT NULL,
  "instanceId" TEXT NOT NULL,
  "flowNodeId" TEXT,
  "stepCode" TEXT NOT NULL,
  "stepName" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "approverRoleCode" TEXT NOT NULL,
  "approverRoleCodes" JSONB NOT NULL,
  "required" BOOLEAN NOT NULL DEFAULT true,
  "requiredApprovals" INTEGER NOT NULL DEFAULT 1,
  "consensusType" TEXT NOT NULL DEFAULT 'all',
  "slaHours" INTEGER,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "approvalCount" INTEGER NOT NULL DEFAULT 0,
  "rejectedCount" INTEGER NOT NULL DEFAULT 0,
  "dueAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ApprovalFlowInstanceNode_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ApprovalFlowInstanceApproval" (
  "id" TEXT NOT NULL,
  "instanceId" TEXT NOT NULL,
  "instanceNodeId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "actorId" TEXT,
  "actorPhone" TEXT,
  "actorName" TEXT,
  "remark" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ApprovalFlowInstanceApproval_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ApprovalFlow_roleCode_key" ON "ApprovalFlow"("roleCode");
CREATE INDEX "ApprovalFlow_targetUserType_roleCode_idx" ON "ApprovalFlow"("targetUserType", "roleCode");
CREATE INDEX "ApprovalFlow_enabled_updatedAt_idx" ON "ApprovalFlow"("enabled", "updatedAt");
CREATE UNIQUE INDEX "ApprovalFlowNode_flowId_stepCode_key" ON "ApprovalFlowNode"("flowId", "stepCode");
CREATE INDEX "ApprovalFlowNode_flowId_sequence_idx" ON "ApprovalFlowNode"("flowId", "sequence");
CREATE INDEX "ApprovalFlowInstance_flowId_createdAt_idx" ON "ApprovalFlowInstance"("flowId", "createdAt");
CREATE INDEX "ApprovalFlowInstance_roleCode_status_createdAt_idx" ON "ApprovalFlowInstance"("roleCode", "status", "createdAt");
CREATE INDEX "ApprovalFlowInstance_businessType_businessId_createdAt_idx" ON "ApprovalFlowInstance"("businessType", "businessId", "createdAt");
CREATE INDEX "ApprovalFlowInstance_status_slaDueAt_idx" ON "ApprovalFlowInstance"("status", "slaDueAt");
CREATE INDEX "ApprovalFlowInstanceNode_instanceId_sequence_idx" ON "ApprovalFlowInstanceNode"("instanceId", "sequence");
CREATE INDEX "ApprovalFlowInstanceNode_status_dueAt_idx" ON "ApprovalFlowInstanceNode"("status", "dueAt");
CREATE UNIQUE INDEX "ApprovalFlowInstanceApproval_instanceNodeId_actorId_key" ON "ApprovalFlowInstanceApproval"("instanceNodeId", "actorId");
CREATE INDEX "ApprovalFlowInstanceApproval_instanceId_createdAt_idx" ON "ApprovalFlowInstanceApproval"("instanceId", "createdAt");
CREATE INDEX "ApprovalFlowInstanceApproval_actorId_createdAt_idx" ON "ApprovalFlowInstanceApproval"("actorId", "createdAt");

ALTER TABLE "ApprovalFlowNode"
  ADD CONSTRAINT "ApprovalFlowNode_flowId_fkey"
  FOREIGN KEY ("flowId") REFERENCES "ApprovalFlow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ApprovalFlowInstance"
  ADD CONSTRAINT "ApprovalFlowInstance_flowId_fkey"
  FOREIGN KEY ("flowId") REFERENCES "ApprovalFlow"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ApprovalFlowInstanceNode"
  ADD CONSTRAINT "ApprovalFlowInstanceNode_instanceId_fkey"
  FOREIGN KEY ("instanceId") REFERENCES "ApprovalFlowInstance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ApprovalFlowInstanceApproval"
  ADD CONSTRAINT "ApprovalFlowInstanceApproval_instanceId_fkey"
  FOREIGN KEY ("instanceId") REFERENCES "ApprovalFlowInstance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ApprovalFlowInstanceApproval"
  ADD CONSTRAINT "ApprovalFlowInstanceApproval_instanceNodeId_fkey"
  FOREIGN KEY ("instanceNodeId") REFERENCES "ApprovalFlowInstanceNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
