import json
import boto3
import os
from typing import List, Dict
from urllib.parse import unquote_plus
from decimal import Decimal

# AWS clients at module level for reuse across warm invocations
s3_client = boto3.client('s3')
dynamodb = boto3.resource('dynamodb')
bedrock_runtime = boto3.client('bedrock-runtime')

def lambda_handler(event, context):
    """
    Process uploaded documentation files:
    1. Extract text from S3 object
    2. Chunk text into manageable pieces
    3. Generate embeddings using Bedrock Titan
    4. Store in DynamoDB for retrieval
    """
    try:
        # Validate environment variables
        table_name = os.environ.get('DOCS_TABLE_NAME')
        bucket_name = os.environ.get('DOCS_BUCKET_NAME')
        
        if not table_name or not bucket_name:
            raise ValueError("Missing required environment variables")
        
        table = dynamodb.Table(table_name)
        
        # Process S3 event
        for record in event['Records']:
            bucket = record['s3']['bucket']['name']
            key = unquote_plus(record['s3']['object']['key'])
            
            print(f"Processing document: {key}")
            
            # Download document from S3
            response = s3_client.get_object(Bucket=bucket, Key=key)
            content = response['Body'].read().decode('utf-8')
            
            # Chunk the document
            chunks = chunk_text(content, chunk_size=1000, overlap=200)
            
            # Process each chunk
            for idx, chunk in enumerate(chunks):
                # Generate embedding
                embedding = generate_embedding(chunk)
                
                # Convert float embeddings to Decimal for DynamoDB
                embedding_decimal = [Decimal(str(val)) for val in embedding]
                
                # Store in DynamoDB
                table.put_item(Item={
                    'pk': f'DOC#{key}',
                    'sk': f'CHUNK#{idx:04d}',
                    'content': chunk,
                    'embedding': embedding_decimal,
                    'doc_key': key,
                    'chunk_index': idx,
                })
            
            print(f"Processed {len(chunks)} chunks for {key}")
        
        return {
            'statusCode': 200,
            'body': json.dumps({'message': 'Documents processed successfully'})
        }
        
    except ValueError as e:
        print(f"Validation error: {str(e)}")
        return {
            'statusCode': 400,
            'body': json.dumps({'error': str(e)})
        }
    except Exception as e:
        print(f"Error processing documents: {str(e)}")
        return {
            'statusCode': 500,
            'body': json.dumps({'error': 'Internal server error'})
        }


def chunk_text(text: str, chunk_size: int = 1000, overlap: int = 200) -> List[str]:
    """Split text into overlapping chunks for better context preservation"""
    chunks = []
    start = 0
    text_length = len(text)
    
    while start < text_length:
        end = start + chunk_size
        chunk = text[start:end]
        
        # Try to break at sentence boundary
        if end < text_length:
            last_period = chunk.rfind('.')
            last_newline = chunk.rfind('\n')
            break_point = max(last_period, last_newline)
            
            if break_point > chunk_size // 2:
                chunk = chunk[:break_point + 1]
                end = start + break_point + 1
        
        chunks.append(chunk.strip())
        start = end - overlap
    
    return chunks


def generate_embedding(text: str) -> List[float]:
    """Generate embedding using Amazon Titan Embeddings V2"""
    try:
        response = bedrock_runtime.invoke_model(
            modelId='amazon.titan-embed-text-v2:0',
            body=json.dumps({
                'inputText': text,
                'dimensions': 512,
                'normalize': True
            })
        )
        
        result = json.loads(response['body'].read())
        return result['embedding']
        
    except Exception as e:
        print(f"Error generating embedding: {str(e)}")
        raise
