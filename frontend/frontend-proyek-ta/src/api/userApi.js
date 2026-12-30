import axiosClient from './axiosClient';

export const getUsers = (params = {}) =>
  axiosClient.get('/users', { params });

export const createUser = (payload) =>
  axiosClient.post('/users', payload);

export const updateUser = (id, payload) =>
  axiosClient.put(`/users/${id}`, payload);

export const updateUserStatus = (id, is_active) =>
  axiosClient.patch(`/users/${id}/status`, { is_active });

export const resetUserPassword = (id, new_password) =>
  axiosClient.patch(`/users/${id}/reset-password`, { new_password });
