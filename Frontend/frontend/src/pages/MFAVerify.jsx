import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';
import './Auth.css';

export default function MFAVerify() {
    const [token, setToken] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();
    const { login } = useAuth();

    const handleVerifyMFA = async (e) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            const userId = localStorage.getItem('userId');
            const response = await api.post('/auth/verify-mfa', { userId, token });

            // Guardar token JWT y usuario (backend devuelve user + token)
            login(response.data.user, response.data.token);
            navigate('/dashboard');
        } catch (err) {
            setError(err.response?.data?.error || 'Código inválido');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="auth-container">
            <div className="auth-card">
                <h2>Verificación de 2FA</h2>
                <p>Ingresa el código de 6 dígitos de tu app de autenticación</p>
                {error && <div className="error">{error}</div>}

                <form onSubmit={handleVerifyMFA}>
                    <div className="form-group">
                        <label htmlFor="token">Código de Autenticación</label>
                        <input
                            id="token"
                            type="text"
                            value={token}
                            onChange={(e) => setToken(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            maxLength="6"
                            placeholder="000000"
                            required
                        />
                    </div>

                    <button type="submit" disabled={loading || token.length !== 6}>
                        {loading ? 'Verificando...' : 'Verificar'}
                    </button>
                </form>

                <p>
                    <a href="/">Volver al login</a>
                </p>
            </div>
        </div>
    );
}
