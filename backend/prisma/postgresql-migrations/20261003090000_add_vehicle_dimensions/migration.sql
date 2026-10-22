-- AlterTable: add dimensions column to Vehicle table
ALTER TABLE "Vehicle" ADD COLUMN "dimensions" JSONB DEFAULT '{}';
