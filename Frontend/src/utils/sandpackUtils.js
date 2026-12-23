
export function detectDependencies(files) {
    const deps = {};

    if (!files) return deps;

    const filePaths = Object.keys(files);

    const allCode = Object.values(files)
        .map(file => typeof file === 'string' ? file : file?.content || '')
        .join('\n');

    const isLocalFileOrFolder = (pkgName) => {
        const name = pkgName.startsWith('@/') 
            ? pkgName.substring(2) 
            : pkgName;

        return (
            pkgName.startsWith('@/') ||
            pkgName.startsWith('./') ||
            pkgName.startsWith('../') ||
            filePaths.some(path => {
                const cleanPath = path.replace(/^\//, '');

                return (
                    cleanPath === name ||
                    cleanPath.startsWith(`${name}/`) ||
                    cleanPath.replace(/\.[^/.]+$/, '') === name
                );
            })
        );
    };

    const importRegex =
        /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;

    let match;

    while ((match = importRegex.exec(allCode)) !== null) {
        const rawImport = match[1];

        if (
            rawImport.startsWith('.') ||
            rawImport.startsWith('/') ||
            rawImport.startsWith('#')
        ) {
            continue;
        }

        const pkg = rawImport.startsWith('@')
            ? rawImport.split('/').slice(0, 2).join('/')
            : rawImport.split('/')[0];

        if (
            pkg &&
            pkg !== 'react' &&
            pkg !== 'react-dom' &&
            !isLocalFileOrFolder(pkg)
        ) {
            deps[pkg] = 'latest';
        }
    }

    return deps;
}
