import React, { useEffect, useMemo, useRef, useState } from 'react';

import {
    SandpackCodeEditor,
    SandpackLayout,
    SandpackPreview,
    SandpackProvider,
    useSandpack
} from '@codesandbox/sandpack-react';

import { detectDependencies } from '../utils/sandpackUtils';
import { useAppContext } from '../context/AppContext';
import SandpackErrorMonitor from './SandpackErrorMonitor';


const TW_IMPORT = 'import "@tailwindcss/browser";\n';

// preview ke liye jodi gayi lines ko hatata hai
const cleanCode = (code) =>
    code.replace(/^(if \(!document\.getElementById\("tw-cdn"\)\).*\n|import "@tailwindcss\/browser";\n)+/, '');


function SandpackFileWatcher({ onLiveFilesChange }) {

    const { sandpack } = useSandpack();
    const { files } = sandpack;

    const { activeProject, updateProjectFiles } = useAppContext();

    const activeProjectRef = useRef(activeProject);

    useEffect(() => {
        activeProjectRef.current = activeProject;
    }, [activeProject]);

    useEffect(() => {

        const project = activeProjectRef.current;

        if (!project) return;

        const updatedFiles = {};
        let hasChanges = false;

        for (const [path, fileObj] of Object.entries(files)) {

            const fileCode = cleanCode(fileObj.code);

            updatedFiles[path] = fileCode;

            const originalContent =
                typeof project.files[path] === 'string'
                    ? project.files[path]
                    : project.files[path]?.content;

            if (originalContent !== undefined && originalContent !== fileCode) {
                hasChanges = true;
            }
        }

        onLiveFilesChange(updatedFiles);

        if (hasChanges) {
            updateProjectFiles(updatedFiles);
        }

    }, [files]);

    return null;
}


const PreviewPanel = ({ project, activeFile, showCode }) => {

    const [showErrorOverlay, setShowErrorOverlay] = useState(true);

    const [liveFiles, setLiveFiles] = useState(project.files);

    const currentKey = `${project._id}-${project.version}`;

    const [prevProjectKey, setPrevProjectKey] = useState(currentKey);

    if (prevProjectKey !== currentKey) {
        setPrevProjectKey(currentKey);
        setLiveFiles(project.files);
    }

    const handleLiveFilesChange = (newFiles) => {

        setLiveFiles((prev) => {

            const changed =
                Object.keys(newFiles).length !== Object.keys(prev).length ||
                Object.entries(newFiles).some(([path, code]) => prev[path] !== code);

            return changed ? newFiles : prev;
        });
    };

    const sandpackFiles = useMemo(() => {

        const spFiles = {};

        for (const [path, content] of Object.entries(liveFiles || {})) {

            const fileCode =
                typeof content === 'string'
                    ? content
                    : content?.content || '';

            spFiles[path] = {
                code: cleanCode(fileCode),
                active: path === activeFile,
            };
        }

        const appPath = ['/App.js', '/App.jsx', '/src/App.js', '/src/App.jsx']
            .find((p) => spFiles[p]);

        if (appPath) {
            spFiles[appPath].code = TW_IMPORT + spFiles[appPath].code;
        }

        return spFiles;

    }, [liveFiles, activeFile]);

    const dependencies = useMemo(() => ({
        ...detectDependencies(liveFiles),
        '@tailwindcss/browser': '4.1.13',
    }), [liveFiles]);

    return (
        <div className="h-full w-full">

            <SandpackProvider
                key={project._id}
                style={{ height: '100%' }}
                template="react"
                files={sandpackFiles}
                customSetup={{ dependencies }}
                options={{
                    externalResources: [
                        'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css',
                    ],
                    logLevel: 0,
                }}
                theme="light"
            >

                <SandpackFileWatcher onLiveFilesChange={handleLiveFilesChange} />

                <SandpackErrorMonitor onErrorChange={setShowErrorOverlay} />

                <SandpackLayout style={{ height: '100%', border: 'none', borderRadius: 0 }}>

                    {showCode && (
                        <SandpackCodeEditor
                            showTabs
                            showLineNumbers
                            showInlineErrors
                            wrapContent
                            style={{ height: '100%', flex: 1, minWidth: 0 }}
                        />
                    )}

                    <SandpackPreview
                        showNavigator={false}
                        showRefreshButton
                        showOpenInCodeSandbox={false}
                        showSandpackErrorOverlay={showErrorOverlay}
                        style={{ height: '100%', flex: showCode ? 1 : 2, minWidth: 0 }}
                    />

                </SandpackLayout>

            </SandpackProvider>

        </div>
    );
};

export default PreviewPanel;