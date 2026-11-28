import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";

import ParticleBackground from "../components/ParticleBackground";
import GlowBackground from "../components/GlowBackground";

import { avatarGroups, classicAvatars, portraitsInGroup } from "../data/avatars";
import AvatarBadge from "../components/AvatarBadge";
import { createGuestPlayer } from "../services/api";

function GuestSetup() {
    const navigate = useNavigate();

    const [name, setName] = useState("");
    const [selectedAvatar, setSelectedAvatar] = useState("men1");
    const [avatarGroup, setAvatarGroup] = useState("men");
    const [error, setError] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleContinue = async () => {

        if (!name.trim()) {
            setError("Player name is required");
            return;
        }

        setError("");
        setIsSubmitting(true);

        try {
            const session = await createGuestPlayer(name.trim(), selectedAvatar);
            const player = session.player;
            sessionStorage.setItem("battleChessSessionToken", session.session_token);
            localStorage.setItem(
                "battleChessUser",
                JSON.stringify({
                    id: player.id,
                    name: player.username,
                    avatar: player.avatar,
                    rating: player.rating,
                    level: player.level,
                    coins: player.coins,
                })
            );
            navigate("/dashboard");
        } catch (requestError) {
            setError(requestError.response?.data?.error || "Unable to create your profile. Start the backend and try again.");
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gaming-darker">

            <ParticleBackground />
            <GlowBackground />

            <motion.div
                initial={{ opacity: 0, y: 60 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.7 }}
                className="glass-card relative z-10 w-[min(520px,calc(100%-32px))] rounded-[32px] p-6 sm:p-10"
            >

                <div className="mb-10 text-center">

                    <h1 className="gaming-heading text-metallic-gold text-5xl">
                        CREATE PROFILE
                    </h1>

                    <p className="mt-4 text-slate-400">
                        Choose your battle identity
                    </p>

                </div>

                <div className="mb-8">

                    <label className="mb-3 block text-sm text-cyan-400">
                        PLAYER NAME
                    </label>

                    <input
                        type="text"
                        placeholder="Enter your gamer name"
                        value={name}
                        onChange={(e) => {
                            setName(e.target.value);

                            if (error) {
                                setError("");
                            }
                        }}
                        className={`w-full rounded-2xl border bg-slate-900/60 px-5 py-4 text-white outline-none transition-all

${error
                                ? "border-red-500 shadow-[0_0_20px_rgba(239,68,68,0.4)]"
                                : "border-cyan-400/20 focus:border-cyan-400 focus:shadow-cyanGlow"
                            }
`}
                    />
                    {error && (
                        <p className="mt-3 text-sm text-red-400">
                            {error}
                        </p>
                    )}

                </div>

                <div>

                    <label className="mb-4 block text-sm text-cyan-400">
                        SELECT AVATAR
                    </label>

                    <div className="avatar-picker-tabs" role="tablist">
                        {avatarGroups.map((group) => (
                            <button key={group.id} type="button" role="tab" aria-selected={avatarGroup === group.id} className={avatarGroup === group.id ? "is-active" : ""} onClick={() => setAvatarGroup(group.id)}>
                                {group.label}
                            </button>
                        ))}
                    </div>

                    <div className="avatar-picker-grid">
                        {avatarGroup === "classic"
                            ? classicAvatars.map((glyph) => (
                                <button key={glyph} type="button" className={`avatar-option ${selectedAvatar === glyph ? "is-selected" : ""}`} onClick={() => setSelectedAvatar(glyph)}>
                                    <AvatarBadge avatar={glyph} size={64} />
                                </button>
                            ))
                            : portraitsInGroup(avatarGroup).map((entry) => (
                                <button key={entry.id} type="button" className={`avatar-option ${selectedAvatar === entry.id ? "is-selected" : ""}`} onClick={() => setSelectedAvatar(entry.id)}>
                                    <AvatarBadge avatar={entry.id} size={72} />
                                    <small>{entry.label}</small>
                                </button>
                            ))}
                    </div>
                    <p className="avatar-picker-note">
                        {avatarGroup === "classic"
                            ? "Classic piece avatars sit at the 3D table as a faceless player."
                            : "Your character sits at the 3D table with this face, hair and outfit."}
                    </p>

                </div>

                <button
                    onClick={handleContinue}
                    disabled={isSubmitting}
                    className="mt-10 w-full rounded-2xl bg-gradient-to-r from-cyan-400 to-blue-500 py-4 text-lg font-bold text-black transition-all duration-300 hover:scale-[1.02] hover:shadow-cyanGlow"
                >
                    {isSubmitting ? "CREATING PROFILE..." : "ENTER ARENA"}
                </button>

            </motion.div>
        </div>
    );
}

export default GuestSetup;