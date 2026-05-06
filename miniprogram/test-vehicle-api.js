/**
 * 车辆管理模块API对接测试
 */

const http = require('http');

const BASE_URL = 'localhost';
const PORT = 3001;
const testPhone = '13800138000';
const testCode = '123456';

let testToken = '';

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
    console.log('✅ 登录成功\n');
    return true;
  }
  console.log('❌ 登录失败');
  return false;
}

async function test1_getVehicleList() {
  console.log('=== 测试1：获取车辆列表 ===');
  try {
    const res = await request('GET', '/vehicles?page=1&pageSize=5');
    console.log('状态码:', res.status);

    if (res.data.code === 0) {
      console.log('✅ 测试通过');
      console.log('车辆数量:', res.data.data.list?.length || 0);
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

async function test2_getVehicleDetail() {
  console.log('\n=== 测试2：获取车辆详情 ===');
  try {
    // 先获取列表找到一个车辆ID
    const listRes = await request('GET', '/vehicles?page=1&pageSize=1');
    if (listRes.data.code !== 0 || !listRes.data.data.list?.length) {
      console.log('⚠️ 跳过测试：没有可用车辆');
      return false;
    }

    const vehicleId = listRes.data.data.list[0].id;
    const res = await request('GET', `/vehicles/${vehicleId}`);
    console.log('状态码:', res.status);

    if (res.data.code === 0) {
      console.log('✅ 测试通过');
      console.log('车辆名称:', res.data.data.name);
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
  console.log('║   车辆管理模块API对接测试              ║');
  console.log('╚════════════════════════════════════════╝\n');

  if (!await login()) {
    console.log('登录失败，无法继续测试');
    return;
  }

  const results = [];
  results.push(await test1_getVehicleList());
  results.push(await test2_getVehicleDetail());

  const passed = results.filter(r => r).length;
  console.log('\n╔════════════════════════════════════════╗');
  console.log('║          测试结果                      ║');
  console.log('╚════════════════════════════════════════╝');
  console.log(`通过: ${passed}/${results.length}`);
}

runTests().catch(console.error);
