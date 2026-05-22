export function createWorkbenchGreeting(profile) {
  const nickname = profile?.realName || profile?.nickname || profile?.phone || '现场执行员'
  return `${nickname} 已登录，正在读取后端实时现场记录。`
}

export function createWorkbenchCards(profile, summary = {}) {
  return [
    {
      label: '当前账号',
      value: profile?.phone || '--',
      tip: '来源：/v1/users/profile'
    },
    {
      label: '待接记录',
      value: String(summary?.pending ?? 0),
      tip: `总计 ${summary?.total ?? 0}`
    },
    {
      label: '进行中记录',
      value: String((summary?.accepted ?? 0) + (summary?.inProgress ?? 0)),
      tip: `已完成 ${summary?.completed ?? 0}`
    }
  ]
}
