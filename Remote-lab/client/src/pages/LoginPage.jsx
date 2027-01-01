import { useEffect, useState } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import api from '../api';

function LoginPage({ onLogin }) {
    const location = useLocation();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();

    useEffect(() => {
        if (location.state?.signupEmail) {
            setEmail(location.state.signupEmail);
            setPassword('');
        }
    }, [location.state]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setLoading(true);
        try {
            const res = await api.post('/auth/login', { email, password });
            onLogin(res.data.token, res.data.user);
            navigate('/dashboard');
        } catch (err) {
            console.error(err);
            setError(err.response?.data?.message || 'Login failed');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex">
            <div className="flex flex-1">
                {/* Left panel – branding */}
                <div className="hidden md:flex flex-1 bg-slate-900 text-slate-100 items-center justify-center flex-col gap-4 p-10">
                    <h1 className="text-3xl font-bold tracking-tight">
                        Remote Lab Assistance System
                    </h1>
                    <p className="text-slate-300 max-w-md text-center">
                        Monitor student screens, manage lab sessions, and collaborate in real-time.
                    </p>
                </div>

                {/* Right panel – login form */}
                <div className="flex-1 flex items-center justify-center p-8">
                    <form
                        onSubmit={handleSubmit}
                        className="w-full max-w-sm space-y-5"
                    >
                        <h2 className="text-2xl font-semibold text-slate-900 mb-2">
                            Sign in
                        </h2>
                        <p className="text-sm text-slate-500">
                            Don&apos;t have an account?{' '}
                            <Link
                                to="/signup"
                                className="text-sky-600 hover:text-sky-700 font-medium"
                            >
                                Create one
                            </Link>
                        </p>
                        <p className="text-sm text-slate-500 mb-4">
                            Use your instructor, student, or admin account.
                        </p>

                        <div className="space-y-1">
                            <label className="block text-sm font-medium text-slate-700">
                                Email
                            </label>
                            <input
                                type="email"
                                value={email}
                                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
                                onChange={(e) => setEmail(e.target.value)}
                            />
                        </div>

                        <div className="space-y-1">
                            <label className="block text-sm font-medium text-slate-700">
                                Password
                            </label>
                            <input
                                type="password"
                                value={password}
                                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
                                onChange={(e) => setPassword(e.target.value)}
                            />
                        </div>

                        {error && (
                            <div className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                                {error}
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full inline-flex items-center justify-center rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-medium px-4 py-2.5 transition-colors"
                        >
                            {loading ? 'Logging in…' : 'Log in'}
                        </button>

                
                    </form>
                </div>
            </div>
        </div>
    );
}

export default LoginPage;
