import apiClient from './client';

// Authenticate an existing account using email or mobile and password.
export async function login(identifier, password) {
  const loginDetails = {
    identifier: identifier.trim(),
    password: password,
  };

  const response = await apiClient.post('/auth/login', loginDetails);

  return response.data.data;
}
