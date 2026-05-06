import crypto from "node:crypto";
import { FastifyInstance } from "fastify";
import { hashPassword, verifyPassword } from "../../utils/password.js";
import { sha256 } from "../../utils/tokens.js";

async function buildLoginPayload(app: FastifyInstance, accountId: string) {
  const account = await app.prisma.account.findUniqueOrThrow({
    where: { id: accountId },
    include: { userProfile: true }
  });

  const token = await app.jwt.sign({
    accountId: account.id,
    phone: account.phone,
    userType: account.userType
  });

  const refreshToken = `${crypto.randomUUID()}${crypto.randomUUID().replaceAll("-", "")}`;

  await app.prisma.refreshSession.create({
    data: {
      accountId: account.id,
      tokenHash: sha256(refreshToken),
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30)
    }
  });

  return {
    token,
    refreshToken,
    user: {
      id: account.id,
      nickname: account.userProfile?.nickname ?? "",
      avatar: account.userProfile?.avatar ?? "",
      phone: account.phone,
      gender: account.userProfile?.gender ?? 0,
      roles: [
        {
          id: 1,
          code: account.userType === "pc_admin" ? "pc_admin" : "normal",
          name: account.userType === "pc_admin" ? "平台管理员" : "普通用户",
          type: account.userType === "pc_admin" ? "admin" : "customer"
        }
      ]
    },
    isNewUser: false
  };
}

export async function sendCode() {
  return {
    success: true,
    codeId: crypto.randomUUID(),
    expireIn: 300
  };
}

export async function register(app: FastifyInstance, input: { phone: string; password: string; nickname?: string; avatar?: string }) {
  const existing = await app.prisma.account.findUnique({ where: { phone: input.phone } });
  const passwordHash = await hashPassword(input.password);

  const account = existing
    ? await app.prisma.account.update({
        where: { phone: input.phone },
        data: {
          passwordHash,
          userProfile: {
            upsert: {
              update: {
                nickname: input.nickname ?? "新用户",
                avatar: input.avatar ?? "https://example.com/avatar-default.png"
              },
              create: {
                nickname: input.nickname ?? "新用户",
                avatar: input.avatar ?? "https://example.com/avatar-default.png"
              }
            }
          }
        }
      })
    : await app.prisma.account.create({
        data: {
          phone: input.phone,
          passwordHash,
          userProfile: {
            create: {
              nickname: input.nickname ?? "新用户",
              avatar: input.avatar ?? "https://example.com/avatar-default.png"
            }
          }
        }
      });

  return buildLoginPayload(app, account.id);
}

export async function login(app: FastifyInstance, phone: string, password: string) {
  const account = await app.prisma.account.findUnique({ where: { phone } });

  if (!account || !(await verifyPassword(password, account.passwordHash))) {
    const error = new Error("手机号或密码错误");
    (error as Error & { statusCode?: number }).statusCode = 400;
    throw error;
  }

  return buildLoginPayload(app, account.id);
}

export async function loginWithCode(app: FastifyInstance, phone: string) {
  const account = await app.prisma.account.findUnique({ where: { phone } });
  if (!account) {
    return register(app, {
      phone,
      password: "123456",
      nickname: "验证码用户"
    });
  }
  return buildLoginPayload(app, account.id);
}

export async function refreshToken(app: FastifyInstance, refreshToken: string) {
  const session = await app.prisma.refreshSession.findFirst({
    where: {
      tokenHash: sha256(refreshToken),
      revokedAt: null,
      expiresAt: { gt: new Date() }
    }
  });

  if (!session) {
    const error = new Error("refresh token invalid");
    (error as Error & { statusCode?: number }).statusCode = 401;
    throw error;
  }

  await app.prisma.refreshSession.update({
    where: { id: session.id },
    data: { revokedAt: new Date() }
  });

  return buildLoginPayload(app, session.accountId);
}
