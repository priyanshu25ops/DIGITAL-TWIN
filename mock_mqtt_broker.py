import socket
import select
import threading

PORT = 1883
HOST = '0.0.0.0'

clients = {} # socket -> client information (subscribed topics, etc.)
lock = threading.Lock()

def parse_mqtt_string(data, offset):
    """ Helper to parse length-prefixed strings in MQTT packets """
    if offset + 2 > len(data):
        return None, offset
    length = (data[offset] << 8) | data[offset+1]
    offset += 2
    if offset + length > len(data):
        return None, offset
    value = data[offset:offset+length].decode('utf-8', errors='ignore')
    offset += length
    return value, offset

def handle_client(client_sock, addr):
    print(f"[MOCK MQTT BROKER] New connection from {addr}")
    client_sock.setblocking(0)
    
    buf = bytearray()
    
    while True:
        try:
            # Poll socket for readability
            r, _, _ = select.select([client_sock], [], [], 1.0)
            if not r:
                continue
                
            data = client_sock.recv(4096)
            if not data:
                break
                
            buf.extend(data)
            
            while len(buf) > 0:
                packet_type = buf[0] >> 4
                
                # Check remaining length
                if len(buf) < 2:
                    break # Wait for more data
                    
                # Decode remaining length according to MQTT spec
                rem_len = 0
                multiplier = 1
                length_bytes = 0
                while True:
                    if 1 + length_bytes >= len(buf):
                        break
                    digit = buf[1 + length_bytes]
                    rem_len += (digit & 127) * multiplier
                    multiplier *= 128
                    length_bytes += 1
                    if (digit & 128) == 0:
                        break
                        
                if len(buf) < (1 + length_bytes + rem_len):
                    # Incomplete packet, wait for more data
                    break
                    
                packet = buf[1 + length_bytes : 1 + length_bytes + rem_len]
                packet_raw_len = 1 + length_bytes + rem_len
                
                # PROCESS PACKET
                if packet_type == 1: # CONNECT
                    print(f"[MOCK MQTT BROKER] Processing CONNECT packet from {addr}")
                    # Respond with CONNACK: [0x20, 0x02, 0x00, 0x00]
                    client_sock.sendall(bytes([0x20, 0x02, 0x00, 0x00]))
                    with lock:
                        clients[client_sock] = {"topics": set(), "addr": addr}
                        
                elif packet_type == 8: # SUBSCRIBE
                    # Packet ID is first 2 bytes
                    if len(packet) >= 2:
                        msg_id = packet[0:2]
                        offset = 2
                        subscribed_topics = []
                        while offset < len(packet):
                            topic, offset = parse_mqtt_string(packet, offset)
                            if topic:
                                offset += 1 # Skip QoS byte
                                subscribed_topics.append(topic)
                                
                        print(f"[MOCK MQTT BROKER] Client {addr} subscribed to: {subscribed_topics}")
                        with lock:
                            if client_sock in clients:
                                for t in subscribed_topics:
                                    clients[client_sock]["topics"].add(t)
                                    
                        # Respond with SUBACK
                        # Header 0x90, length 3, MsgID (2 bytes), QoS granted (1 byte: 0x00)
                        suback = bytearray([0x90, 0x03])
                        suback.extend(msg_id)
                        suback.append(0x00) # QoS 0 accepted
                        client_sock.sendall(suback)
                        
                elif packet_type == 3: # PUBLISH
                    # Parse topic
                    offset = 0
                    topic, offset = parse_mqtt_string(packet, offset)
                    
                    if topic:
                        # For QoS 0, there is no packet identifier, payload is remainder
                        payload = packet[offset:].decode('utf-8', errors='ignore')
                        print(f"[MOCK MQTT BROKER] PUBLISH topic='{topic}', payload='{payload[:80]}...' from {addr}")
                        
                        # Forward to all subscribed sockets
                        with lock:
                            for sock, info in clients.items():
                                if sock != client_sock: # Don't send back to publisher
                                    for sub_topic in info["topics"]:
                                        if match_topic(sub_topic, topic):
                                            try:
                                                sock.sendall(buf[:packet_raw_len])
                                            except Exception as e:
                                                print(f"[MOCK MQTT BROKER] Forward failed to {info['addr']}: {e}")
                                            
                elif packet_type == 12: # PINGREQ
                    # Respond with PINGRESP: [0xD0, 0x00]
                    client_sock.sendall(bytes([0xD0, 0x00]))
                    
                elif packet_type == 14: # DISCONNECT
                    break
                    
                # Consume packet from buffer
                del buf[:packet_raw_len]
                
        except socket.error as e:
            if e.errno != socket.errno.EWOULDBLOCK:
                break
        except Exception as e:
            print(f"[MOCK MQTT BROKER] Error handling client: {e}")
            break
            
    # Cleanup
    with lock:
        if client_sock in clients:
            print(f"[MOCK MQTT BROKER] Connection closed for client {clients[client_sock]['addr']}")
            del clients[client_sock]
    client_sock.close()

def match_topic(sub_topic, pub_topic):
    """ Simple MQTT topic filter matching for '+' wildcards """
    if sub_topic == pub_topic:
        return True
    sub_parts = sub_topic.split('/')
    pub_parts = pub_topic.split('/')
    if len(sub_parts) != len(pub_parts):
        return False
    for s, p in zip(sub_parts, pub_parts):
        if s == '+':
            continue
        if s != p:
            return False
    return True

def start_broker():
    server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        server.bind((HOST, PORT))
        server.listen(5)
        print(f"[MOCK MQTT BROKER] Server listening on {HOST}:{PORT}")
    except Exception as e:
        print(f"[MOCK MQTT BROKER] Bind failed: {e}")
        return

    while True:
        try:
            client_sock, addr = server.accept()
            t = threading.Thread(target=handle_client, args=(client_sock, addr), daemon=True)
            t.start()
        except KeyboardInterrupt:
            break
        except Exception as e:
            print(f"[MOCK MQTT BROKER] Accept error: {e}")
            break

if __name__ == "__main__":
    start_broker()
