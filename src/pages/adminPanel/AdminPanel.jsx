import { faArrowLeft, faChartLine, faClipboard, faMagnifyingGlass, faRotateRight, faUsers } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { collection, deleteField, doc, getDoc, getDocs, updateDoc } from "firebase/firestore";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import defUser from '../../assets/default_user.jpg';
import { AuthContext } from "../../components/context/AuthContext";
import { db } from "../../firebase";
import './adminPanel.scss';

const AdminPanel = () => {
    const { currentUser } = useContext(AuthContext);
    const navigate = useNavigate();

    const [activeTab, setActiveTab] = useState("users");
    const [users, setUsers] = useState([]);
    const [posts, setPosts] = useState([]);

    const [authzLoading, setAuthzLoading] = useState(true);
    const [dataLoading, setDataLoading] = useState(false);
    const [err, setErr] = useState(null);

    const [userSearch, setUserSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("all");
    const [postSearch, setPostSearch] = useState("");

    const [selectedUid, setSelectedUid] = useState(null);
    const [selectedDoc, setSelectedDoc] = useState(null);
    const [drawerLoading, setDrawerLoading] = useState(false);

    const [toast, setToast] = useState(null);
    const toastTimer = useRef(null);

    const showToast = useCallback((message, type = "ok") => {
        clearTimeout(toastTimer.current);
        setToast({ message, type });
        toastTimer.current = setTimeout(() => setToast(null), 3500);
    }, []);

    useEffect(() => () => clearTimeout(toastTimer.current), []);

    useEffect(() => {
        const run = async () => {
            if (!selectedUid) return;
            setDrawerLoading(true);
            try {
                const snap = await getDoc(doc(db, "users", selectedUid));
                setSelectedDoc(snap.exists() ? { id: snap.id, ...snap.data() } : null);
            } finally {
                setDrawerLoading(false);
            }
        };
        run();
    }, [selectedUid]);

    useEffect(() => {
        const handleEsc = (e) => {
            if (e.key === "Escape") setSelectedUid(null);
        };
        document.addEventListener("keydown", handleEsc);
        return () => document.removeEventListener("keydown", handleEsc);
    }, []);

    useEffect(() => {
        const verifyAdmin = async () => {
            try {
                if (!currentUser?.uid) return;
                const snap = await getDoc(doc(db, "users", currentUser.uid));
                if (!snap.exists() || snap.data()?.role !== "admin") {
                    navigate("/");
                    return;
                }
                setAuthzLoading(false);
            } catch (e) {
                setErr("Failed to verify admin privileges.");
                navigate("/");
            }
        };
        verifyAdmin();
    }, [currentUser?.uid, navigate]);

    const fetchAll = useCallback(async () => {
        setDataLoading(true);
        setErr(null);
        try {
            const usersSnap = await getDocs(collection(db, "users"));
            const usersData = usersSnap.docs.map(d => ({ id: d.id, ...d.data() }));
            setUsers(usersData);

            const postsSnap = await getDocs(collection(db, "userPosts"));
            const postsData = [];
            postsSnap.forEach(d => {
                const map = d.data() || {};
                Object.values(map).forEach(p => postsData.push(p));
            });
            setPosts(postsData);
        } catch (e) {
            setErr("Failed to load data.");
        } finally {
            setDataLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!authzLoading) fetchAll();
    }, [authzLoading, fetchAll]);

    const usersByUid = useMemo(() => {
        const map = {};
        users.forEach(u => { if (u.uid) map[u.uid] = u; });
        return map;
    }, [users]);

    const postCountByUid = useMemo(() => {
        const map = {};
        posts.forEach(p => { map[p.ownerUid] = (map[p.ownerUid] || 0) + 1; });
        return map;
    }, [posts]);

    const filteredUsers = useMemo(() => {
        const q = userSearch.trim().toLowerCase();
        return users.filter(u => {
            const status = u.status === "banned" ? "banned" : "active";
            if (statusFilter !== "all" && status !== statusFilter) return false;
            if (!q) return true;
            return [u.displayName, u.email, u.uid]
                .some(v => typeof v === "string" && v.toLowerCase().includes(q));
        });
    }, [users, userSearch, statusFilter]);

    const filteredPosts = useMemo(() => {
        const q = postSearch.trim().toLowerCase();
        if (!q) return posts;
        return posts.filter(p => {
            const ownerName = usersByUid[p.ownerUid]?.displayName || "";
            return (
                (typeof p.title === "string" && p.title.toLowerCase().includes(q)) ||
                ownerName.toLowerCase().includes(q) ||
                (typeof p.ownerUid === "string" && p.ownerUid.toLowerCase().includes(q)) ||
                (Array.isArray(p.tags) && p.tags.some(t => t.toLowerCase().includes(q)))
            );
        });
    }, [posts, postSearch, usersByUid]);

    const analytics = useMemo(() => {
        let totalComments = 0;
        let totalLikes = 0;
        const tagCounts = {};

        posts.forEach(p => {
            totalComments += p.comments ? Object.keys(p.comments).length : 0;
            totalLikes += Array.isArray(p.likes) ? p.likes.length : 0;
            if (Array.isArray(p.tags)) {
                p.tags.forEach(t => { tagCounts[t] = (tagCounts[t] || 0) + 1; });
            }
        });

        const topTags = Object.entries(tagCounts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 6);

        const topPosters = Object.entries(postCountByUid)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([uid, count]) => ({
                uid,
                count,
                name: usersByUid[uid]?.displayName || uid,
                photoURL: usersByUid[uid]?.photoURL || ""
            }));

        return {
            totalUsers: users.length,
            bannedUsers: users.filter(u => u.status === "banned").length,
            totalPosts: posts.length,
            totalComments,
            totalLikes,
            topTags,
            topPosters
        };
    }, [users, posts, postCountByUid, usersByUid]);

    const applyUserStatus = (userId, status) => {
        setUsers(prev => prev.map(u => u.uid === userId ? { ...u, status } : u));
        setSelectedDoc(prev => (prev && (prev.uid === userId || prev.id === userId)) ? { ...prev, status } : prev);
    };

    const banUser = async (userId) => {
        if (userId === currentUser?.uid) {
            showToast("You cannot ban yourself.", "danger");
            return;
        }
        const name = usersByUid[userId]?.displayName || userId;
        if (!window.confirm(`Ban ${name}? They will be signed out and unable to log in.`)) return;
        try {
            await updateDoc(doc(db, "users", userId), { status: "banned" });
            applyUserStatus(userId, "banned");
            showToast(`${name} has been banned.`);
        } catch (error) {
            showToast("Error banning user.", "danger");
        }
    };

    const unbanUser = async (userId) => {
        const name = usersByUid[userId]?.displayName || userId;
        try {
            await updateDoc(doc(db, "users", userId), { status: "active" });
            applyUserStatus(userId, "active");
            showToast(`${name} has been unbanned.`);
        } catch (error) {
            showToast("Error unbanning user.", "danger");
        }
    };

    const removePost = async (post) => {
        if (!window.confirm(`Remove post "${post.title || "Untitled"}"? This cannot be undone.`)) return;
        try {
            await updateDoc(doc(db, "userPosts", post.ownerUid), { [post.id]: deleteField() });
            setPosts(prev => prev.filter(p => !(p.id === post.id && p.ownerUid === post.ownerUid)));
            showToast("Post removed.");
        } catch (error) {
            showToast("Error removing post.", "danger");
        }
    };

    if (authzLoading) {
        return <div className="admin-panel admin-loading">Verifying admin…</div>;
    }

    return (
        <div className="admin-panel">
            <aside className="sidebarAdmin">
                <div className="adminBrand">
                    <span className="brandTitle">RUSH <span>ADMIN</span></span>
                </div>
                <ul>
                    <li
                        className={activeTab === "users" ? "active" : ""}
                        onClick={() => setActiveTab("users")}
                    >
                        <FontAwesomeIcon icon={faUsers} />
                        <span>Users</span>
                    </li>
                    <li
                        className={activeTab === "posts" ? "active" : ""}
                        onClick={() => setActiveTab("posts")}
                    >
                        <FontAwesomeIcon icon={faClipboard} />
                        <span>Posts</span>
                    </li>
                    <li
                        className={activeTab === "analytics" ? "active" : ""}
                        onClick={() => setActiveTab("analytics")}
                    >
                        <FontAwesomeIcon icon={faChartLine} />
                        <span>Analytics</span>
                    </li>
                </ul>
                <div className="sidebarFooter">
                    <button className="btn ghost fullWidth" onClick={fetchAll} disabled={dataLoading}>
                        <FontAwesomeIcon icon={faRotateRight} /> {dataLoading ? "Refreshing…" : "Refresh data"}
                    </button>
                    <button className="btn ghost fullWidth" onClick={() => navigate("/")}>
                        <FontAwesomeIcon icon={faArrowLeft} /> Back to forum
                    </button>
                </div>
            </aside>

            <main className="main-content">
                {err && <div className="alert error">{err}</div>}

                {activeTab === "users" && (
                    <section className="users-tab panel">
                        <div className="panelHeader">
                            <h2>User Management</h2>
                            <span className="panelCount">{filteredUsers.length} of {users.length}</span>
                        </div>
                        <div className="toolbar">
                            <div className="searchBox">
                                <FontAwesomeIcon icon={faMagnifyingGlass} />
                                <input
                                    type="text"
                                    placeholder="Search by name, email or UID…"
                                    value={userSearch}
                                    onChange={(e) => setUserSearch(e.target.value)}
                                />
                            </div>
                            <div className="filterChips">
                                {["all", "active", "banned"].map(f => (
                                    <button
                                        key={f}
                                        className={`chipBtn ${statusFilter === f ? "active" : ""}`}
                                        onClick={() => setStatusFilter(f)}
                                    >
                                        {f}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div className="tableWrap">
                            <table>
                                <thead>
                                    <tr>
                                        <th>User</th>
                                        <th>Email</th>
                                        <th>User ID</th>
                                        <th>Posts</th>
                                        <th>Status</th>
                                        <th>Role</th>
                                        <th>Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredUsers.map((u) => (
                                        <tr
                                            key={u.id}
                                            className="clickable"
                                            onClick={() => setSelectedUid(u.uid || u.id)}
                                            tabIndex={0}
                                            onKeyDown={(e) => e.key === 'Enter' && setSelectedUid(u.uid || u.id)}
                                        >
                                            <td>
                                                <div className="userCell">
                                                    <img src={u.photoURL || defUser} alt="" />
                                                    <span>{u.displayName || "—"}</span>
                                                </div>
                                            </td>
                                            <td className="mono">{u.email || "—"}</td>
                                            <td className="mono small">{u.uid}</td>
                                            <td>{postCountByUid[u.uid] || 0}</td>
                                            <td><span className={`badge ${u.status === "banned" ? "danger" : "ok"}`}>{u.status || "active"}</span></td>
                                            <td>{u.role === "admin" ? <span className="badge admin">admin</span> : (u.role || "user")}</td>
                                            <td className="actions">
                                                {u.status === "banned"
                                                    ? <button className="btn ghost" onClick={(e) => { e.stopPropagation(); unbanUser(u.uid); }}>Unban</button>
                                                    : <button className="btn danger" onClick={(e) => { e.stopPropagation(); banUser(u.uid); }}>Ban</button>}
                                            </td>
                                        </tr>
                                    ))}
                                    {!filteredUsers.length && !dataLoading && (
                                        <tr><td colSpan="7" className="empty">No users found.</td></tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </section>
                )}

                {activeTab === "posts" && (
                    <section className="posts-tab panel">
                        <div className="panelHeader">
                            <h2>Post Management</h2>
                            <span className="panelCount">{filteredPosts.length} of {posts.length}</span>
                        </div>
                        <div className="toolbar">
                            <div className="searchBox">
                                <FontAwesomeIcon icon={faMagnifyingGlass} />
                                <input
                                    type="text"
                                    placeholder="Search by title, author or tag…"
                                    value={postSearch}
                                    onChange={(e) => setPostSearch(e.target.value)}
                                />
                            </div>
                        </div>
                        <div className="tableWrap">
                            <table>
                                <thead>
                                    <tr>
                                        <th>Title</th>
                                        <th>Author</th>
                                        <th>Tags</th>
                                        <th>Likes</th>
                                        <th>Comments</th>
                                        <th>Posted</th>
                                        <th>Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredPosts.map((p, idx) => (
                                        <tr key={`${p.id}-${idx}`}>
                                            <td className="titleCol">{p.title || "—"}</td>
                                            <td>
                                                <div className="userCell">
                                                    <img src={usersByUid[p.ownerUid]?.photoURL || defUser} alt="" />
                                                    <span>{usersByUid[p.ownerUid]?.displayName || p.ownerUid}</span>
                                                </div>
                                            </td>
                                            <td className="tagsCol">
                                                {Array.isArray(p.tags) && p.tags.length ? (
                                                    <div className="tagList">
                                                        {p.tags.map((t, i) => <span key={`${t}-${i}`} className="chip">{t}</span>)}
                                                    </div>
                                                ) : "—"}
                                            </td>
                                            <td>{p.likes?.length || 0}</td>
                                            <td>{p.comments ? Object.keys(p.comments).length : 0}</td>
                                            <td className="small muted">{p.time || "—"}</td>
                                            <td className="actions">
                                                <button className="btn ghost" onClick={() => navigate(`/postDetail/${p.ownerUid}/${p.id}`)}>View</button>
                                                <button className="btn danger" onClick={() => removePost(p)}>Remove</button>
                                            </td>
                                        </tr>
                                    ))}
                                    {!filteredPosts.length && !dataLoading && (
                                        <tr><td colSpan="7" className="empty">No posts found.</td></tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </section>
                )}

                {activeTab === "analytics" && (
                    <section className="analytics-tab panel">
                        <h2>Analytics</h2>
                        <div className="cards">
                            <div className="statCard">
                                <p className="label">Total Users</p>
                                <p className="value">{analytics.totalUsers}</p>
                            </div>
                            <div className="statCard">
                                <p className="label">Banned Users</p>
                                <p className="value">{analytics.bannedUsers}</p>
                            </div>
                            <div className="statCard">
                                <p className="label">Total Posts</p>
                                <p className="value">{analytics.totalPosts}</p>
                            </div>
                            <div className="statCard">
                                <p className="label">Total Comments</p>
                                <p className="value">{analytics.totalComments}</p>
                            </div>
                            <div className="statCard">
                                <p className="label">Total Likes</p>
                                <p className="value">{analytics.totalLikes}</p>
                            </div>
                        </div>

                        <div className="analyticsColumns">
                            <div className="listCard">
                                <h3>Top Tags</h3>
                                {analytics.topTags.length ? (
                                    <ul>
                                        {analytics.topTags.map(([tag, count]) => (
                                            <li key={tag}>
                                                <span className="chip">{tag}</span>
                                                <span className="listCount">{count} {count === 1 ? "post" : "posts"}</span>
                                            </li>
                                        ))}
                                    </ul>
                                ) : <p className="empty">No tags yet.</p>}
                            </div>
                            <div className="listCard">
                                <h3>Most Active Users</h3>
                                {analytics.topPosters.length ? (
                                    <ul>
                                        {analytics.topPosters.map(poster => (
                                            <li key={poster.uid}>
                                                <div className="userCell">
                                                    <img src={poster.photoURL || defUser} alt="" />
                                                    <span>{poster.name}</span>
                                                </div>
                                                <span className="listCount">{poster.count} {poster.count === 1 ? "post" : "posts"}</span>
                                            </li>
                                        ))}
                                    </ul>
                                ) : <p className="empty">No posts yet.</p>}
                            </div>
                        </div>
                    </section>
                )}

                {selectedUid && (
                    <div className="drawerOverlay" onClick={() => setSelectedUid(null)}>
                        <aside className="drawer" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
                            <div className="drawerHeader">
                                <h3>User Details</h3>
                                <button className="iconBtn" onClick={() => setSelectedUid(null)} aria-label="Close">×</button>
                            </div>
                            <div className="drawerBody">
                                {drawerLoading ? (
                                    <div className="inlineLoader">Loading…</div>
                                ) : selectedDoc ? (
                                    <>
                                        <div className="userSummary">
                                            <img src={selectedDoc.photoURL || defUser} alt="" />
                                            <div>
                                                <div className="name">{selectedDoc.displayName || "—"}</div>
                                                <div className="muted mono small">{selectedDoc.email || "—"}</div>
                                                <div className="muted mono small">{selectedDoc.uid || selectedDoc.id}</div>
                                            </div>
                                        </div>
                                        <div className="drawerStats">
                                            <div>
                                                <span className="label">Status</span>
                                                <span className={`badge ${selectedDoc.status === "banned" ? "danger" : "ok"}`}>{selectedDoc.status || "active"}</span>
                                            </div>
                                            <div>
                                                <span className="label">Role</span>
                                                <span>{selectedDoc.role || "user"}</span>
                                            </div>
                                            <div>
                                                <span className="label">Posts</span>
                                                <span>{postCountByUid[selectedDoc.uid || selectedDoc.id] || 0}</span>
                                            </div>
                                        </div>
                                        <button
                                            className="btn ghost fullWidth"
                                            onClick={() => navigate(`/profile/${selectedDoc.uid || selectedDoc.id}`)}
                                        >
                                            View profile
                                        </button>
                                        <pre className="jsonView">{JSON.stringify(selectedDoc, null, 2)}</pre>
                                    </>
                                ) : (
                                    <div className="empty">User not found.</div>
                                )}
                            </div>
                            <div className="drawerFooter">
                                {selectedDoc?.status === "banned" ? (
                                    <button className="btn ghost" onClick={() => { unbanUser(selectedDoc.uid || selectedDoc.id); }}>Unban</button>
                                ) : (
                                    <button className="btn danger" onClick={() => { banUser(selectedDoc.uid || selectedDoc.id); }}>Ban</button>
                                )}
                            </div>
                        </aside>
                    </div>
                )}

                {toast && (
                    <div className={`toast ${toast.type}`} role="status">
                        {toast.message}
                    </div>
                )}
            </main>
        </div>
    );
};

export default AdminPanel;
