import React, { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import Loading from '../components/Loading'
import { AlertCircleIcon } from 'lucide-react'
import FullPagePreview from '../components/FullPagePreview'
import api from '../api/api'
import { useAppContext } from '../context/AppContext'

const PreviewPage = () => {

  const { id } = useParams()
  const { activeProject: project, loadingActiveProject: loading, loadProject } = useAppContext()

  useEffect(() => {
    if (id) {
      loadProject(id)
    }
  }, [id])

  if (loading) {
    return <Loading />
  }

  if (!project) {
    return (
      <div className="h-screen flex items-center justify-center gap-2">
        <AlertCircleIcon />
        <p>Project not found</p>
      </div>
    )
  }

  return (
    <FullPagePreview files={project.files} />
  )
}
export default PreviewPage