/**
 * 联系人状态管理
 */

import { defineStore } from 'pinia';
import { ref } from 'vue';
import { getContacts, createContact, updateContact, deleteContact } from '@/api/contact';
import { logger } from '@/utils/logger';
import type { Contact, CreateContactParams, UpdateContactParams } from '@/types/contact';

function isNotFoundError(error: unknown) {
    return Boolean(
        error &&
        typeof error === 'object' &&
        ((error as { statusCode?: unknown }).statusCode === 404 ||
            (error as { code?: unknown }).code === 404)
    );
}

export const useContactStore = defineStore('contact', () => {
    // 状态
    const contactList = ref<Contact[]>([]);
    const currentContact = ref<Contact | null>(null);

    // 获取联系人列表
    const fetchContacts = async () => {
        try {
            const res = await getContacts();
            if (res.code === 0) {
                // 空值检查：确保 res.data 是数组
                contactList.value = Array.isArray(res.data) ? res.data : [];
                return contactList.value;
            }
            return null;
        } catch (error) {
            logger.error('获取联系人列表失败', error);
            // 发生错误时，保持 contactList 为空数组，避免 null 导致迭代错误
            contactList.value = [];
            return null;
        }
    };

    // 添加联系人
    const addContact = async (data: CreateContactParams) => {
        try {
            const res = await createContact(data);
            if (res.code === 0) {
                await fetchContacts(); // 刷新列表
                return true;
            }
            return false;
        } catch (error) {
            logger.error('添加联系人失败', error);
            return false;
        }
    };

    // 编辑联系人
    const editContact = async (id: string, data: UpdateContactParams) => {
        try {
            const res = await updateContact(id, data);
            if (res.code === 0) {
                await fetchContacts(); // 刷新列表
                return true;
            }
            return false;
        } catch (error) {
            if (isNotFoundError(error)) {
                await fetchContacts();
            }
            logger.error('编辑联系人失败', error);
            return false;
        }
    };

    // 删除联系人
    const removeContact = async (id: string) => {
        try {
            const res = await deleteContact(id);
            if (res.code === 0) {
                await fetchContacts(); // 刷新列表
                return true;
            }
            return false;
        } catch (error) {
            logger.error('删除联系人失败', error);
            return false;
        }
    };

    return {
        // 状态
        contactList,
        currentContact,
        // 方法
        fetchContacts,
        addContact,
        editContact,
        removeContact
    };
});
