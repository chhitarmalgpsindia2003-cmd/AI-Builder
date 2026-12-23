import React, { useMemo, useState } from 'react';

import {
    SandpackLayout,
    SandpackPreview,
    SandpackProvider
} from '@codesandbox/sandpack-react';

import { detectDependencies } from '../utils/sandpackUtils';
import SandpackErrorMonitor from './SandpackErrorMonitor';


const FullPagePreview = ({ files }) => {

    const [showErrorOverlay, setShowErrorOverlay] = useState(true);

    const sandpackFiles = useMemo(() => {

        if (!files) return {};

        const spFiles = {};

        for (const [path, content] of Object.entries(files)) {

            spFiles[path] = {
                code: typeof content === 'string'
                    ? content
                    : content?.content || ''
            };
        }

        return spFiles;

    }, [files]);

    const dependencies = useMemo(() => {

        if (!files) return {};

        return detectDependencies(files);

    }, [files]);

    return (
        <div style={{ height: '100vh', width: '100%' }}>

            <SandpackProvider
                style={{ height: '100%' }}
                template="react"
                files={sandpackFiles}
                customSetup={{ dependencies }}
                options={{
                    bundlerURL: 'https://sandpack-bundler.codesandbox.io',
                    externalResources: [
                        'https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.1.13/dist/index.global.js',
                        'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css',
                    ],
                    logLevel: 0,
                }}
            >

                <SandpackErrorMonitor onErrorChange={setShowErrorOverlay} />

                <SandpackLayout
                    style={{
                        height: '100%',
                        width: '100%',
                        border: 'none',
                        borderRadius: 0,
                        background: 'transparent',
                    }}
                >

                    <SandpackPreview
                        showNavigator={false}
                        showRefreshButton={false}
                        showOpenInCodeSandbox={false}
                        showSandpackErrorOverlay={showErrorOverlay}
                        style={{ height: '100%', width: '100%' }}
                    />

                </SandpackLayout>

            </SandpackProvider>

        </div>
    );
};

export default FullPagePreview;