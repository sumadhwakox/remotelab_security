import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import api from '../api';

function SignupPage({ onSignup }) {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [role, setRole] = useState('student');
    const [allowInstructor, setAllowInstructor] = useState(false);
    const [instructorInviteCode, setInstructorInviteCode] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();

    useEffect(() => {
        const fetchRegistrationOptions = async () => {
            try {
                const res = await api.get('/auth/registration-options');
                setAllowInstructor(res.data.allowInstructor === true);
            } catch (err) {
                console.error('Registration options error', err);
            }
        };

        fetchRegistrationOptions();
    }, []);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');

        if (!name.trim() || !email.trim() || !password.trim()) {
            setError('Name, email, and password are required.');
            return;
        }
        if (password !== confirmPassword) {
            setError('Passwords do not match.');
            return;
        }

        const normalizedEmail = email.trim().toLowerCase();

        setLoading(true);
        try {
            await api.post('/auth/register', {
                name: name.trim(),
                email: normalizedEmail,
                password,
                role,
                instructorInviteCode: role === 'instructor' ? instructorInviteCode : undefined,
            });

            navigate('/login', { state: { signupEmail: normalizedEmail } });
        } catch (err) {
            console.error(err);
            if (err.response?.status === 409) {
                setError(`Email "${normalizedEmail}" is already registered. Please use a different email or log in.`);
            } else {
                setError(err.response?.data?.message || 'Signup failed');
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex">
            <div className="flex flex-1">
                {/* Left panel – branding (same feel as login) */}
                <div className="hidden md:flex flex-1 bg-slate-900 text-slate-100 items-center justify-center flex-col gap-4 p-10">
                    <h1 className="text-3xl font-bold tracking-tight">
                        Create your Remote Lab account
                    </h1>
                    <p className="text-slate-300 max-w-md text-center text-sm">
                        Join as a student or instructor to participate in live remote lab
                        sessions with real-time monitoring and collaboration.
                    </p>
                </div>

                {/* Right panel – signup form */}
                <div className="flex-1 flex items-center justify-center p-8">
                    <form
                        onSubmit={handleSubmit}
                        className="w-full max-w-sm space-y-5"
                    >
                        <div>
                            <h2 className="text-2xl font-semibold text-slate-900 mb-1">
                                Sign up
                            </h2>
                            <p className="text-sm text-slate-500">
                                Already have an account?{' '}
                                <Link
                                    to="/login"
                                    className="text-sky-600 hover:text-sky-700 font-medium"
                                >
                                    Log in
                                </Link>
                            </p>
                        </div>

                        <div className="space-y-1">
                            <label className="block text-sm font-medium text-slate-700">
                                Full name
                            </label>
                            <input
                                type="text"
                                value={name}
                                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
                                onChange={(e) => setName(e.target.value)}
                                placeholder="John Doe"
                            />
                        </div>

                        <div className="space-y-1">
                            <label className="block text-sm font-medium text-slate-700">
                                Email
                            </label>
                            <input
                                type="email"
                                value={email}
                                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="you@example.com"
                            />
                        </div>

                        <div className="space-y-1">
                            <label className="block text-sm font-medium text-slate-700">
                                Role
                            </label>
                            <select
                                value={role}
                                onChange={(e) => setRole(e.target.value)}
                                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
                            >
                                <option value="student">Student</option>
                                {allowInstructor && <option value="instructor">Instructor</option>}
                            </select>
                        </div>

                        {role === 'instructor' && (
                            <div className="space-y-1">
                                <label className="block text-sm font-medium text-slate-700">
                                    Instructor invitation code
                                </label>
                                <input
                                    type="password"
                                    value={instructorInviteCode}
                                    required
                                    autoComplete="off"
                                    onChange={(e) => setInstructorInviteCode(e.target.value)}
                                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                                    placeholder="Enter invitation code"
                                />
                            </div>
                        )}

                        <div className="space-y-1">
                            <label className="block text-sm font-medium text-slate-700">
                                Password
                            </label>
                            <input
                                type="password"
                                minLength={12}
                                maxLength={128}
                                value={password}
                                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="At least 12 characters"
                            />
                        </div>

                        <div className="space-y-1">
                            <label className="block text-sm font-medium text-slate-700">
                                Confirm password
                            </label>
                            <input
                                type="password"
                                value={confirmPassword}
                                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                placeholder="••••••••"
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
                            {loading ? 'Creating account…' : 'Sign up'}
                        </button>

                        <p className="text-xs text-slate-400">
                            By creating an account, you agree to follow your institution’s lab
                            usage policies.
                        </p>
                    </form>
                </div>
            </div>
        </div>

    );
}

export default SignupPage;
