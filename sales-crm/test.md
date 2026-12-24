Browser opens the app
    ↓
index.html creates <div id="root">
    ↓
main.jsx loads
    ↓
document.getElementById('root') finds that element
    ↓
createRoot(element) creates the React root
    ↓
render(...) starts the React tree
    ↓
BrowserRouter supplies routing
    ↓
AuthProvider initializes authentication state
    ↓
readStoredAuth() reads localStorage.auth
    ↓
AuthProvider shares session state and helpers
    ↓
App returns route definitions
    ↓
React Router matches the URL
    ├── /login → Login
    └── /dashboard/... → ProtectedRoute
                              ├── Signed out → /login
                              ├── Permissions pending → loading UI
                              ├── Permission error → retry UI
                              └── Ready → Dashboard
                                             ↓
                                      Sidebar + Header
                                             ↓
                                      Selected page in Outlet











User types credentials
    ↓
Input onChange callbacks
    ↓
setEmail / setPassword
    ↓
React updates the controlled inputs

User submits the form
    ↓
Login.handleSubmit(event)
    ├── preventDefault()
    ├── Clear old error
    ├── Validate inputs
    ├── Set submitting state
    └── await login({ email, password })
                ↓
        AuthContext.login()
                ↓
        api.post('/api/auth/login', body)
                ↓
        Axios request interceptor
                ↓
        HTTP request to backend
                ↓
        Login response arrives
                ↓
        Validate user and tokens
                ↓
        api.get('/api/auth/me', explicit new token)
                ↓
        Axios request interceptor
                ↓
        HTTP request to backend
                ↓
        Account response arrives
                ↓
        Validate account and permissions
                ↓
        saveSession(data, account)
            ├── Save localStorage.auth
            ├── Update permission state
            ├── Update auth state
            └── Return user
                ↓
        login() resolves to user
                ↓
handleSubmit() resumes
    ↓
navigate('/dashboard')
    ↓
ProtectedRoute allows access
    ↓
Dashboard layout and home page render















