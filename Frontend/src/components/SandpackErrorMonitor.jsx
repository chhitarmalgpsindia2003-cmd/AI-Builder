import { useEffect } from 'react';
import { useSandpack } from '@codesandbox/sandpack-react';
import toast from 'react-hot-toast';
import { useAppContext } from '../context/AppContext';

// Component dobara mount hone par bhi ginti yaad rahe (endless loop se bachne ke liye)
const attempts = {};
const NETWORK = ['Failed to fetch', 'col.csbops.io', 'ERR_CONNECTION_TIMED_OUT', 'net::ERR', 'NetworkError', 'TIME_OUT'];

const SandpackErrorMonitor = ({ onErrorChange }) => {
    const { sandpack } = useSandpack();
    const { error } = sandpack;
    const { activeProject, chatLoading, showCode, handleChat } = useAppContext();
    const message = error?.message || '';
    const isNetworkError = NETWORK.some((text) => message.includes(text));

    useEffect(() => {
        onErrorChange(!isNetworkError);
    }, [isNetworkError, onErrorChange]);

    useEffect(() => {
        // Code editor khula ho to aapke likhte waqt auto-fix nahi chalega
        if (!message || isNetworkError || chatLoading || showCode || !activeProject?._id) return;

        const timer = setTimeout(() => {
            const count = (attempts[activeProject._id] ||= { total: 0 });
            if (count.total >= 4 || (count[message] || 0) >= 2) return;
            count.total += 1;
            count[message] = (count[message] || 0) + 1;

            toast("Error mila, AI theek kar raha hai...");
            handleChat(`Preview mein ye error aa raha hai, isko fix karo. Design aur content mat badlo.\nFile: ${error.path || 'pata nahi'}\nError: ${message.slice(0, 1500)}`);
        }, 3000);

        return () => clearTimeout(timer);
    }, [message, isNetworkError, chatLoading, showCode, activeProject?._id]);

    return null;
};

export default SandpackErrorMonitor;