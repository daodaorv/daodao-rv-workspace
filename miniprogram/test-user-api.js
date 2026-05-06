/**
 * 用户管理模块API对接测试
 * 测试用户认证和用户信息相关API
 */

const http = require('http');

const BASE_URL = 'localhost';
const PORT = 3001;
const testPhone = '13800138000';
const testCode = '123456';
const testPassword = 'password123';

let testToken = '';
let testRefreshToken = '';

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

// 先登录获取Token
async function login() {
  console.log('正在登录获取Token...');
  const res = await request('POST', '/auth/login-with-code', {
    phone: testPhone,
    code: testCode
  });

  if (res.data.code === 0) {
    testToken = res.data.data.token;
    testRefreshToken = res.data.data.refreshToken;
    console.log('✅ 登录成功\n');
    return true;
  }
  console.log('❌ 登录失败');
  return false;
}

async function test1_refreshToken() {
  console.log('=== 测试1：刷新Token ===');
  try {
    const res = await request('POST', '/auth/refresh-token', {
      refreshToken: testRefreshToken
    });
    console.log('状态码:', res.status);

    if (res.data.code === 0) {
      console.log('✅ 测试通过');
      console.log('新Token:', res.data.data.token.substring(0, 20) + '...');
      testToken = res.data.data.token;
      return true;
    } else {
      console.log('❌ 测试失败:', res.data.message);
      return false;
    }
  } catch (error) {
    console.log('❌ 测试失败:', error.message);
    return false;
  }
}

async function test2_updateProfile() {
  console.log('\n=== 测试2：更新用户资料 ===');
  try {
    const res = await request('PUT', '/users/profile', {
      nickname: '测试用户更新',
      gender: 'male',
      birthday: '1990-01-01'
    });
    console.log('状态码:', res.status);

    if (res.data.code === 0) {
      console.log('✅ 测试通过');
      console.log('更新后昵称:', res.data.data.nickname);
      return true;
    } else {
      console.log('❌ 测试失败:', res.data.message);
      return false;
    }
  } catch (error) {
    console.log('❌ 测试失败:', error.message);
    return false;
  }
}

async function test3_checkLogin() {
  console.log('\n=== 测试3：检查登录状态 ===');
  try {
    const res = await request('GET', '/auth/check-login');
    console.log('状态码:', res.status);

    if (res.data.code === 0) {
      console.log('✅ 测试通过');
      console.log('登录状态:', res.data.data.isLoggedIn);
      return true;
    } else {
      console.log('❌ 测试失败:', res.data.message);
      return false;
    }
  } catch (error) {
    console.log('❌ 测试失败:', error.message);
    return false;
  }
}

async function test4_logout() {
  console.log('\n=== 测试4：退出登录 ===');
  try {
    const res = await request('POST', '/auth/logout');
    console.log('状态码:', res.status);

    if (res.data.code === 0) {
      console.log('✅ 测试通过');
      return true;
    } else {
      console.log('❌ 测试失败:', res.data.message);
      return false;
    }
  } catch (error) {
    console.log('❌ 测试失败:', error.message);
    return false;
  }
}

async function runTests() {
  console.log('╔════════════════════════════════════════╗');
  console.log('║   用户管理模块API对接测试              ║');
  console.log('╚════════════════════════════════════════╝\n');

  if (!await login()) {
    console.log('登录失败，无法继续测试');
    return;
  }

  const results = [];
  results.push(await test1_refreshToken());
  results.push(await test2_updateProfile());
  results.push(await test3_checkLogin());
  results.push(await test4_logout());

  const passed = results.filter(r => r).length;
  console.log('\n╔════════════════════════════════════════╗');
  console.log('║          测试结果                      ║');
  console.log('╚════════════════════════════════════════╝');
  console.log(`通过: ${passed}/${results.length}`);
  console.log(`成功率: ${(passed / results.length * 100).toFixed(1)}%`);
}

runTests().catch(console.error);
