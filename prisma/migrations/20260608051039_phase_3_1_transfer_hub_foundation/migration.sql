-- CreateTable
CREATE TABLE "transfer_requests" (
    "id" TEXT NOT NULL,
    "requestNumber" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "businessReason" TEXT NOT NULL,
    "remarks" TEXT,
    "decisionRemarks" TEXT,
    "requestedAt" TIMESTAMP(3) NOT NULL,
    "effectiveTransferDate" TIMESTAMP(3),
    "decidedAt" TIMESTAMP(3),
    "requestedByUserId" TEXT NOT NULL,
    "requestedByUsername" TEXT NOT NULL,
    "decidedByUserId" TEXT,
    "decidedByUsername" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "employeeId" TEXT NOT NULL,
    "sourcePoolId" TEXT NOT NULL,
    "destinationPoolId" TEXT NOT NULL,

    CONSTRAINT "transfer_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transfer_status_transitions" (
    "id" TEXT NOT NULL,
    "fromStatus" TEXT NOT NULL,
    "toStatus" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "actorUsername" TEXT NOT NULL,
    "reason" TEXT,
    "transitionedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "transferRequestId" TEXT NOT NULL,

    CONSTRAINT "transfer_status_transitions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "transfer_requests_requestNumber_key" ON "transfer_requests"("requestNumber");

-- CreateIndex
CREATE INDEX "transfer_requests_employeeId_idx" ON "transfer_requests"("employeeId");

-- CreateIndex
CREATE INDEX "transfer_requests_sourcePoolId_idx" ON "transfer_requests"("sourcePoolId");

-- CreateIndex
CREATE INDEX "transfer_requests_destinationPoolId_idx" ON "transfer_requests"("destinationPoolId");

-- CreateIndex
CREATE INDEX "transfer_requests_status_idx" ON "transfer_requests"("status");

-- CreateIndex
CREATE INDEX "transfer_status_transitions_transferRequestId_transitionedA_idx" ON "transfer_status_transitions"("transferRequestId", "transitionedAt");

-- CreateIndex
CREATE INDEX "transfer_status_transitions_actorUserId_idx" ON "transfer_status_transitions"("actorUserId");

-- AddForeignKey
ALTER TABLE "transfer_requests" ADD CONSTRAINT "transfer_requests_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfer_requests" ADD CONSTRAINT "transfer_requests_sourcePoolId_fkey" FOREIGN KEY ("sourcePoolId") REFERENCES "employee_pools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfer_requests" ADD CONSTRAINT "transfer_requests_destinationPoolId_fkey" FOREIGN KEY ("destinationPoolId") REFERENCES "employee_pools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfer_status_transitions" ADD CONSTRAINT "transfer_status_transitions_transferRequestId_fkey" FOREIGN KEY ("transferRequestId") REFERENCES "transfer_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
