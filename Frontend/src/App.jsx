import React from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { GuestLayout, AuthLayout } from './pages/Layout'
import AuthPage from './pages/AuthPage'
import BuilderPage from './pages/BuilderPage'
import PreviewPage from './pages/PreviewPage'
import HomePage from './pages/HomePage'
import { Toaster } from 'react-hot-toast'
import PublishPage from './pages/PublishPage'

export const App = () => {
  return (
    <>
    <Toaster />
      <Routes>
        <Route element={<GuestLayout />}>
          <Route path='/login' element={<AuthPage mode="login" />} />
          <Route path='/register' element={<AuthPage mode="register" />} />
        </Route>

        <Route element={<AuthLayout />}>
          <Route path='/' element={<HomePage />} />
          <Route path='/builder/:id' element={<BuilderPage />} />
          <Route path='/preview/:id' element={<PreviewPage />} />
        </Route>

        <Route path='/publish/:id' element={<PublishPage/>}/>

        <Route path='*' element={<Navigate to="/" replace />} />

      </Routes>
    </>
  )
}
