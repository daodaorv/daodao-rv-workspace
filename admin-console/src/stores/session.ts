import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

export const useSessionStore = defineStore('session', () => {
  const token = ref<string>('')
  const username = ref<string>('平台管理员')

  const isAuthenticated = computed(() => token.value.length > 0)

  function signIn(nextToken: string, nextUsername = '平台管理员') {
    token.value = nextToken
    username.value = nextUsername
  }

  function signOut() {
    token.value = ''
  }

  return {
    token,
    username,
    isAuthenticated,
    signIn,
    signOut
  }
})
