import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'zipp_partner_access_token';

// Persist the access token between app launches.
export async function saveToken(token) {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function getToken() {
  const token = await SecureStore.getItemAsync(TOKEN_KEY);

  return token;
}

export async function removeToken() {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}
