/**
 * API对接测试脚本
 * 用于测试小程序端与后端API的对接
 */

const http = require('http');

// 配置
const BASE_URL = 'localhost';
const PORT = 3001;

// 测试数据
const testPhone = '13800138000';
const testCode = '123456';
const testPassword = 'password123';

let testToken = '';
let _testUserId = '';

// HTTP请求封装
function request(method, path, data = null) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: BASE_URL,
      port: PORT,
      path: `/api/v1${path}`,
      method: method,
      headers: {
        'Content-Type': 'application/json'
      }
    };

    if (testToken) {
      options.headers['Authorization'] = `Bearer ${testToken}`;
    }

    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => body += chunk);
      res.on('end', () => {
        try {
          const response = JSON.parse(body);
          resolve({ status: res.statusCode, data: response });
        } catch (e) {
          resolve({ status: res.statusCode, data: body });
        }
      });
    });

    req.on('error', reject);
    if (data) req.write(JSON.stringify(data));
    req.end();
  });
}

// 测试用例
async function test1_sendCode() {
  console.log('\n=== 测试1：发送验证码 ===');
  try {
    const res = await request('POST', '/auth/send-code', {
      phone: testPhone,
      type: 'login'
    });
    console.log('状态码:', res.status);
    console.log('响应:', JSON.stringify(res.data, null, 2));

    if (res.data.code === 0) {
      console.log('✅ 测试通过 - 验证码发送成功');
      console.log('提示：后端使用固定验证码 123456');
      return true;
    } else {
      console.log('❌ 测试失败 -', res.data.message);
      return false;
    }
  } catch (error) {
    console.log('❌ 测试失败 -', error.message);
    return false;
  }
}

async function test2_register() {
  console.log('\n=== 测试2：用户注册 ===');
  try {
    const res = await request('POST', '/auth/register', {
      phone: testPhone,
      code: testCode,
      password: testPassword,
      userInfo: {
        nickname: '测试用户',
        avatar: 'https://example.com/avatar.jpg'
      }
    });
    console.log('状态码:', res.status);
    console.log('响应:', JSON.stringify(res.data, null, 2));

    if (res.data.code === 0) {
      testToken = res.data.data.token;
      _testUserId = res.data.data.user.id;
      console.log('✅ 测试通过 - 用户注册成功');
      console.log('Token已保存:', testToken.substring(0, 20) + '...');
      return true;
    } else {
      console.log('⚠️ 注册失败（可能用户已存在）:', res.data.message);
      return false;
    }
  } catch (error) {
    console.log('❌ 测试失败 -', error.message);
    return false;
  }
}

async function test3_loginWithPassword() {
  console.log('\n=== 测试3：密码登录 ===');
  try {
    const res = await request('POST', '/auth/login', {
      phone: testPhone,
      password: testPassword
    });
    console.log('状态码:', res.status);
    console.log('响应:', JSON.stringify(res.data, null, 2));

    if (res.data.code === 0) {
      testToken = res.data.data.token;
      _testUserId = res.data.data.user.id;
      console.log('✅ 测试通过 - 密码登录成功');
      console.log('Token已保存:', testToken.substring(0, 20) + '...');
      return true;
    } else {
      console.log('❌ 测试失败 -', res.data.message);
      return false;
    }
  } catch (error) {
    console.log('❌ 测试失败 -', error.message);
    return false;
  }
}

async function test4_loginWithCode() {
  console.log('\n=== 测试4：验证码登录 ===');
  try {
    const res = await request('POST', '/auth/login-with-code', {
      phone: testPhone,
      code: testCode
    });
    console.log('状态码:', res.status);
    console.log('响应:', JSON.stringify(res.data, null, 2));

    if (res.data.code === 0) {
      testToken = res.data.data.token;
      _testUserId = res.data.data.user.id;
      console.log('✅ 测试通过 - 验证码登录成功');
      console.log('Token已保存:', testToken.substring(0, 20) + '...');
      return true;
    } else {
      console.log('❌ 测试失败 -', res.data.message);
      return false;
    }
  } catch (error) {
    console.log('❌ 测试失败 -', error.message);
    return false;
  }
}

async function test5_getUserProfile() {
  console.log('\n=== 测试5：获取用户信息 ===');
  try {
    const res = await request('GET', '/users/profile');
    console.log('状态码:', res.status);
    console.log('响应:', JSON.stringify(res.data, null, 2));

    if (res.data.code === 0) {
      console.log('✅ 测试通过 - 获取用户信息成功');
      return true;
    } else {
      console.log('❌ 测试失败 -', res.data.message);
      return false;
    }
  } catch (error) {
    console.log('❌ 测试失败 -', error.message);
    return false;
  }
}

async function test6_refreshToken() {
  console.log('\n=== 测试6：刷新Token ===');
  try {
    // 先登录获取refreshToken
    const loginRes = await request('POST', '/auth/login', {
      phone: testPhone,
      password: testPassword
    });

    if (loginRes.data.code !== 0) {
      console.log('❌ 登录失败，无法测试刷新Token');
      return false;
    }

    const refreshToken = loginRes.data.data.refreshToken;

    const res = await request('POST', '/auth/refresh-token', {
      refreshToken: refreshToken
    });
    console.log('状态码:', res.status);
    console.log('响应:', JSON.stringify(res.data, null, 2));

    if (res.data.code === 0) {
      console.log('✅ 测试通过 - Token刷新成功');
      return true;
    } else {
      console.log('❌ 测试失败 -', res.data.message);
      return false;
    }
  } catch (error) {
    console.log('❌ 测试失败 -', error.message);
    return false;
  }
}

// 运行所有测试
async function runAllTests() {
  console.log('╔════════════════════════════════════════════════════════╗');
  console.log('║     小程序端与后端API对接测试 - 用户认证模块          ║');
  console.log('╚════════════════════════════════════════════════════════╝');
  console.log('\n测试配置:');
  console.log('- 后端地址:', `http://${BASE_URL}:${PORT}`);
  console.log('- 测试手机号:', testPhone);
  console.log('- 固定验证码:', testCode);
  console.log('- 测试密码:', testPassword);

  const results = [];

  // 测试1：发送验证码
  results.push(await test1_sendCode());

  // 测试2：用户注册（可能失败，因为用户已存在）
  await test2_register();

  // 测试3：密码登录
  results.push(await test3_loginWithPassword());

  // 测试4：验证码登录
  results.push(await test4_loginWithCode());

  // 测试5：获取用户信息
  results.push(await test5_getUserProfile());

  // 测试6：刷新Token
  results.push(await test6_refreshToken());

  // 统计结果
  console.log('\n╔════════════════════════════════════════════════════════╗');
  console.log('║                      测试结果汇总                      ║');
  console.log('╚════════════════════════════════════════════════════════╝');
  const passed = results.filter(r => r).length;
  const total = results.length;
  console.log(`\n总计: ${total} 个测试`);
  console.log(`通过: ${passed} 个 ✅`);
  console.log(`失败: ${total - passed} 个 ❌`);
  console.log(`成功率: ${(passed / total * 100).toFixed(1)}%`);

  if (passed === total) {
    console.log('\n🎉 所有测试通过！用户认证模块对接成功！');
  } else {
    console.log('\n⚠️ 部分测试失败，请检查失败的测试用例');
  }
}

// 执行测试
runAllTests().catch(console.error);
