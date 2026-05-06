import { z } from "zod";

export const sendCodeSchema = z.object({
  phone: z.string().regex(/^1[3-9]\d{9}$/),
  type: z.string().optional().default("login")
});

export const registerSchema = z.object({
  phone: z.string().regex(/^1[3-9]\d{9}$/),
  code: z.string().min(4),
  password: z.string().min(6).default("123456"),
  nickname: z.string().optional(),
  avatar: z.string().optional()
});

export const loginSchema = z.object({
  phone: z.string().regex(/^1[3-9]\d{9}$/),
  password: z.string().min(6)
});

export const loginWithCodeSchema = z.object({
  phone: z.string().regex(/^1[3-9]\d{9}$/),
  code: z.string().min(4)
});

export const wechatLoginSchema = z.object({
  code: z.string().min(1),
  phone: z.string().regex(/^1[3-9]\d{9}$/).optional()
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(10)
});

export const bindPhoneSchema = z.object({
  phone: z.string().regex(/^1[3-9]\d{9}$/),
  code: z.string().min(4)
});

export const updateProfileSchema = z.object({
  nickname: z.string().min(2).max(20).optional(),
  avatar: z.string().url().or(z.string().startsWith("/")).optional(),
  gender: z.number().int().min(0).max(2).optional(),
  realName: z.string().min(2).max(20).optional(),
  idCard: z.string().optional(),
  driverLicenseNo: z.string().optional(),
  driverLicenseFront: z.string().optional(),
  driverLicenseBack: z.string().optional()
});
