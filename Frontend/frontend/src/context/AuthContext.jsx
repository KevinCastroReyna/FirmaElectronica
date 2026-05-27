import { createContext, useState, useEffect } from 'react';

export const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [token, setToken] = useState(null);

    useEffect(() => {
        // Recuperar usuario y token del localStorage y validar token en el servidor
        (async () => {
            setLoading(true);
            const storedToken = localStorage.getItem('token');
            const storedUser = localStorage.getItem('user');

            if (storedToken && storedUser) {
                setToken(storedToken);
                try {
                    setUser(JSON.parse(storedUser));
                } catch (e) {
                    setUser(null);
                }
                setLoading(false);
                return;
            }

            if (storedToken && !storedUser) {
                setToken(storedToken);
                try {
                    const api = (await import('../services/api')).default;
                    const res = await api.get('/auth/me');
                    const userFromServer = res.data.user;
                    setUser(userFromServer);
                    localStorage.setItem('user', JSON.stringify(userFromServer));
                } catch (err) {
                    console.error('Error fetching /auth/me:', err);
                    // Token inválido o expirado: limpiar
                    localStorage.removeItem('token');
                    localStorage.removeItem('user');
                    setToken(null);
                    setUser(null);
                } finally {
                    setLoading(false);
                }
                return;
            }

            // No hay token
            setToken(null);
            setUser(null);
            setLoading(false);
        })();
    }, []);

    const login = (userData, token) => {
        setUser(userData);
        setToken(token);
        localStorage.setItem('token', token);
        localStorage.setItem('user', JSON.stringify(userData));
    };

    const logout = () => {
        setUser(null);
        setToken(null);
        localStorage.removeItem('token');
        localStorage.removeItem('user');
    };

    return (
        <AuthContext.Provider value={{ user, token, login, logout, loading }}>
            {children}
        </AuthContext.Provider>
    );
};
