import { FastifyInstance } from "fastify";
import {
  bindPhoneSchema,
  loginSchema,
  loginWithCodeSchema,
  refreshTokenSchema,
  registerSchema,
  sendCodeSchema,
  updateProfileSchema,
  wechatLoginSchema
} from "./schemas.js";
import * as authService from "./service.js";

function parseBody<T>(schema: { parse: (input: unknown) => T }, body: unknown) {
  return schema.parse(body);
}

export async function authRoutes(app: FastifyInstance) {
  app.post("/v1/auth/send-code", async (request) => {
    parseBody(sendCodeSchema, request.body);
    return { code: 0, message: "success", data: await authService.sendCode() };
  });

  app.post("/v1/auth/register", async (request) => {
    const body = parseBody(registerSchema, request.body);
    return { code: 0, message: "success", data: await authService.register(app, body) };
  });

  app.post("/v1/auth/login", async (request) => {
    const body = parseBody(loginSchema, request.body);
    return { code: 0, message: "success", data: await authService.login(app, body.phone, body.password) };
  });

  app.post("/v1/auth/login-with-code", async (request) => {
    const body = parseBody(loginWithCodeSchema, request.body);
    return { code: 0, message: "success", data: await authService.loginWithCode(app, body.phone) };
  });

  app.post("/v1/auth/wechat-login", async (request) => {
    const body = parseBody(wechatLoginSchema, request.body);
    return { code: 0, message: "success", data: await authService.loginWithCode(app, body.phone ?? "13800138000") };
  });

  app.post("/v1/auth/bind-phone", async (request) => {
    parseBody(bindPhoneSchema, request.body);
    return { code: 0, message: "success", data: { success: true } };
  });

  app.post("/v1/auth/refresh-token", async (request) => {
    const body = parseBody(refreshTokenSchema, request.body);
    const data = await authService.refreshToken(app, body.refreshToken);
    return {
      code: 0,
      message: "success",
      data: {
        token: data.token,
        refreshToken: data.refreshToken
      }
    };
  });

  app.post("/v1/auth/logout", { preHandler: app.authenticate }, async (request) => {
    await app.prisma.refreshSession.updateMany({
      where: { accountId: request.user.accountId, revokedAt: null },
      data: { revokedAt: new Date() }
    });
    return { code: 0, message: "success", data: { success: true } };
  });

  app.get("/v1/users/profile", { preHandler: app.authenticate }, async (request) => {
    const account = await app.prisma.account.findUniqueOrThrow({
      where: { id: request.user.accountId },
      include: { userProfile: true }
    });

    return {
      code: 0,
      message: "success",
      data: {
        id: account.id,
        nickname: account.userProfile?.nickname ?? "",
        avatar: account.userProfile?.avatar ?? "",
        phone: account.phone,
        gender: account.userProfile?.gender ?? 0,
        realName: account.userProfile?.realName,
        idCard: account.userProfile?.idCard,
        driverLicenseNo: account.userProfile?.driverLicenseNo,
        driverLicenseFront: account.userProfile?.driverLicenseFrontUrl,
        driverLicenseBack: account.userProfile?.driverLicenseBackUrl,
        roles: [
          {
            id: 1,
            code: account.userType === "pc_admin" ? "pc_admin" : "normal",
            name: account.userType === "pc_admin" ? "平台管理员" : "普通用户",
            type: account.userType === "pc_admin" ? "admin" : "customer"
          }
        ]
      }
    };
  });

  app.put("/v1/users/profile", { preHandler: app.authenticate }, async (request) => {
    const body = parseBody(updateProfileSchema, request.body);
    const account = await app.prisma.account.update({
      where: { id: request.user.accountId },
      data: {
        userProfile: {
          upsert: {
            update: {
              nickname: body.nickname,
              avatar: body.avatar,
              gender: body.gender,
              realName: body.realName,
              idCard: body.idCard,
              driverLicenseNo: body.driverLicenseNo,
              driverLicenseFrontUrl: body.driverLicenseFront,
              driverLicenseBackUrl: body.driverLicenseBack
            },
            create: {
              nickname: body.nickname ?? "新用户",
              avatar: body.avatar ?? "https://example.com/avatar-default.png",
              gender: body.gender ?? 0,
              realName: body.realName,
              idCard: body.idCard,
              driverLicenseNo: body.driverLicenseNo,
              driverLicenseFrontUrl: body.driverLicenseFront,
              driverLicenseBackUrl: body.driverLicenseBack
            }
          }
        }
      },
      include: { userProfile: true }
    });

    return {
      code: 0,
      message: "success",
      data: {
        id: account.id,
        nickname: account.userProfile?.nickname ?? "",
        avatar: account.userProfile?.avatar ?? "",
        phone: account.phone,
        gender: account.userProfile?.gender ?? 0,
        realName: account.userProfile?.realName,
        idCard: account.userProfile?.idCard,
        driverLicenseNo: account.userProfile?.driverLicenseNo,
        driverLicenseFront: account.userProfile?.driverLicenseFrontUrl,
        driverLicenseBack: account.userProfile?.driverLicenseBackUrl
      }
    };
  });
}
