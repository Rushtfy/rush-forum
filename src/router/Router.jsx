import { useContext } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthContext } from '../components/context/AuthContext';
import AdminPanel from '../pages/adminPanel/AdminPanel';
import CategoriesPost from '../pages/categoriesPost/CategoriesPost';
import Chat from '../pages/chat/Chat';
import Discussions from '../pages/discussions/Discussions';
import FollowPosts from '../pages/followPosts/FollowPosts';
import Login from '../pages/login/Login';
import PostDetail from '../pages/postDetail/PostDetail';
import Profile from '../pages/profile/Profile';
import Register from '../pages/register/Register';
import Settings from '../pages/settings/Settings';
import StartDiscussion from '../pages/startDiscussion/StartDiscussion';

const Router = () => {
    const { currentUser } = useContext(AuthContext);

    const ProtectedRoute = ({ children }) => {
        if (!currentUser) {
            return <Navigate to="/login" />
        }
        return children;
    };

    return (
        <BrowserRouter>
            <Routes>
                <Route index element={
                    <ProtectedRoute>
                        <Discussions />
                    </ProtectedRoute>
                } />
                <Route path='/admin' element={<ProtectedRoute><AdminPanel /></ProtectedRoute>} />
                <Route path='/register' element={<Register />} />
                <Route path='/login' element={<Login />} />
                <Route path='/create' element={<ProtectedRoute><StartDiscussion /></ProtectedRoute>} />
                <Route path='/postDetail/:ownerUid/:id' element={<ProtectedRoute><PostDetail /></ProtectedRoute>} />
                <Route path='/profile/:uid' element={<ProtectedRoute><Profile /></ProtectedRoute>} />
                <Route path='/chat' element={<ProtectedRoute><Chat /></ProtectedRoute>} />
                <Route path='/settings' element={<ProtectedRoute><Settings /></ProtectedRoute>} />
                <Route path='/following' element={<ProtectedRoute><FollowPosts /></ProtectedRoute>} />
                <Route path='/category/:tag' element={<ProtectedRoute><CategoriesPost /></ProtectedRoute>} />
                <Route path='*' element={<Navigate to="/" />} />
            </Routes>
        </BrowserRouter>
    );
};

export default Router;